import type {
  FeasibilityResult,
  ProjectState,
  RiskLevel,
  ScenarioComparisonItem,
} from '../types/feasibility';
import {
  calculateScenarioComparison,
  computeItemDepreciation,
  getCurrencyMultiplier,
} from './feasibilityEngine';

export interface DriverShareItem {
  id: string;
  name: string;
  amount: number;
  sharePct: number;
}

export interface ExecutiveMetricsSummary {
  avgEbitdaMarginPct: number;
  avgNetMarginPct: number;
  operatingRatioPct: number;
  roiPct: number;
  irrSpreadPct: number | null;
  revenueCagrPct: number | null;
  peakRevenueYear: { yearIndex: number; calendarYear: number; amount: number } | null;
  peakNetCashFlowYear: { yearIndex: number; calendarYear: number; amount: number } | null;
  paybackHorizonRatioPct: number | null;
  remainingProductiveYears: number | null;
  revenueDrivers: DriverShareItem[];
  opexDrivers: DriverShareItem[];
  investmentDrivers: DriverShareItem[];
  scenarios: ScenarioComparisonItem[];
  riskCounts: Record<RiskLevel, number>;
  totalRisks: number;
  feasibleCriteriaCount: number;
}

function buildShareList(
  rawItems: Array<{ id: string; name: string; amount: number }>,
): DriverShareItem[] {
  const positive = rawItems
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const total = positive.reduce((sum, item) => sum + item.amount, 0);

  return positive.map((item) => ({
    ...item,
    sharePct: total > 0 ? (item.amount / total) * 100 : 0,
  }));
}

export function computeExecutiveMetrics(
  state: ProjectState,
  result: FeasibilityResult,
): ExecutiveMetricsSummary {
  const operationalFlows = result.cashFlows.filter((cf) => cf.yearIndex >= 1);
  const totalEbitda = operationalFlows.reduce((sum, cf) => sum + cf.ebitda, 0);

  const avgEbitdaMarginPct =
    result.totalRevenueNominal > 0
      ? (totalEbitda / result.totalRevenueNominal) * 100
      : 0;

  const avgNetMarginPct =
    result.totalRevenueNominal > 0
      ? (result.totalNetProfitNominal / result.totalRevenueNominal) * 100
      : 0;

  const operatingRatioPct =
    result.totalRevenueNominal > 0
      ? (result.totalOpexNominal / result.totalRevenueNominal) * 100
      : 0;

  const roiPct =
    result.totalInvestmentNominal > 0
      ? (result.totalNetProfitNominal / result.totalInvestmentNominal) * 100
      : 0;

  const irrSpreadPct =
    result.irr.value !== null ? result.irr.value - state.general.discountRate : null;

  let revenueCagrPct: number | null = null;
  if (operationalFlows.length >= 2) {
    const firstRev = operationalFlows[0].totalRevenue;
    const lastRev = operationalFlows[operationalFlows.length - 1].totalRevenue;
    const periods = operationalFlows.length - 1;
    if (firstRev > 0 && lastRev > 0 && periods > 0) {
      revenueCagrPct = (Math.pow(lastRev / firstRev, 1 / periods) - 1) * 100;
    }
  }

  let peakRevenueYear: ExecutiveMetricsSummary['peakRevenueYear'] = null;
  let peakNetCashFlowYear: ExecutiveMetricsSummary['peakNetCashFlowYear'] = null;
  for (const cf of operationalFlows) {
    if (!peakRevenueYear || cf.totalRevenue > peakRevenueYear.amount) {
      peakRevenueYear = {
        yearIndex: cf.yearIndex,
        calendarYear: cf.calendarYear,
        amount: cf.totalRevenue,
      };
    }
    if (!peakNetCashFlowYear || cf.netCashFlow > peakNetCashFlowYear.amount) {
      peakNetCashFlowYear = {
        yearIndex: cf.yearIndex,
        calendarYear: cf.calendarYear,
        amount: cf.netCashFlow,
      };
    }
  }

  const paybackHorizonRatioPct =
    result.simplePayback.achieved &&
    result.simplePayback.totalYears !== null &&
    state.general.duration > 0
      ? Math.min(100, Math.max(0, (result.simplePayback.totalYears / state.general.duration) * 100))
      : null;

  const remainingProductiveYears =
    result.simplePayback.achieved && result.simplePayback.totalYears !== null
      ? Math.max(0, state.general.duration - result.simplePayback.totalYears)
      : null;

  // Revenue breakdown across operational years
  const revenueTotals = new Map<string, { id: string; name: string; amount: number }>();
  for (const r of state.revenues) {
    revenueTotals.set(r.id, {
      id: r.id,
      name: r.name.trim() || 'Sumber Pendapatan',
      amount: 0,
    });
  }
  for (const cf of operationalFlows) {
    for (const detail of cf.revenuesBySource) {
      const existing = revenueTotals.get(detail.id);
      if (existing) {
        existing.amount += detail.amount;
      } else {
        revenueTotals.set(detail.id, { ...detail });
      }
    }
  }
  const revenueDrivers = buildShareList(Array.from(revenueTotals.values()));

  // Opex breakdown across operational years (+ revenue sharing if active)
  const opexTotals = new Map<string, { id: string; name: string; amount: number }>();
  for (const o of state.opex) {
    opexTotals.set(o.id, {
      id: o.id,
      name: o.name.trim() || 'Biaya Operasional',
      amount: 0,
    });
  }
  for (const cf of operationalFlows) {
    for (const detail of cf.opexByItem) {
      const existing = opexTotals.get(detail.id);
      if (existing) {
        existing.amount += detail.amount;
      } else {
        opexTotals.set(detail.id, { ...detail });
      }
    }
  }
  if (state.general.enableRevenueSharing && result.totalRevenueSharingNominal > 0) {
    opexTotals.set('revenue-sharing', {
      id: 'revenue-sharing',
      name: `Revenue Sharing (${state.general.revenueSharingRate ?? 0}%)`,
      amount: result.totalRevenueSharingNominal,
    });
  }
  const opexDrivers = buildShareList(Array.from(opexTotals.values()));

  // Investment CapEx + Initial Working Capital breakdown
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const rawInvestments: Array<{ id: string; name: string; amount: number }> = state.investments.map(
    (inv, idx) => {
      const sched = computeItemDepreciation(
        inv,
        duration,
        getCurrencyMultiplier(inv.currency, state.general),
      );
      const total = sched.investmentOutflowByYear.reduce((s, v) => s + v, 0);
      return {
        id: inv.id,
        name: inv.name.trim() || `Investasi ${idx + 1}`,
        amount: total,
      };
    },
  );
  if ((state.general.initialWorkingCapital ?? 0) > 0) {
    rawInvestments.push({
      id: 'working-capital-initial',
      name: 'Modal Kerja Awal',
      amount: state.general.initialWorkingCapital,
    });
  }
  const investmentDrivers = buildShareList(rawInvestments);

  const scenarios = calculateScenarioComparison(state);

  const riskCounts: Record<RiskLevel, number> = {
    Tinggi: 0,
    Sedang: 0,
    Rendah: 0,
  };
  for (const risk of state.notes?.risks ?? []) {
    if (risk.level in riskCounts) {
      riskCounts[risk.level] += 1;
    }
  }
  const totalRisks = riskCounts.Tinggi + riskCounts.Sedang + riskCounts.Rendah;

  const feasibleCriteriaCount = [
    result.isNpvFeasible,
    result.isIrrFeasible,
    result.isPaybackFeasible,
    result.isPiFeasible,
  ].filter(Boolean).length;

  return {
    avgEbitdaMarginPct,
    avgNetMarginPct,
    operatingRatioPct,
    roiPct,
    irrSpreadPct,
    revenueCagrPct,
    peakRevenueYear,
    peakNetCashFlowYear,
    paybackHorizonRatioPct,
    remainingProductiveYears,
    revenueDrivers,
    opexDrivers,
    investmentDrivers,
    scenarios,
    riskCounts,
    totalRisks,
    feasibleCriteriaCount,
  };
}
