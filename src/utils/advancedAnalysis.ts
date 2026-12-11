import type { FeasibilityResult, ProjectState } from '../types/feasibility.ts';
import { calculateFeasibility, getCurrencyMultiplier } from './feasibilityEngine.ts';
import { getFrequencyMultiplier, getFrequencyShortLabel } from './unitPricing.ts';

export interface YearlyBreakEvenRow {
  yearIndex: number;
  calendarYear: number;
  projectedRevenue: number;
  fixedOpex: number;
  depreciation: number;
  revenueSharingRatePct: number;
  bepEbitdaRevenue: number | null;
  bepEbitRevenue: number | null;
  marginOfSafetyEbitdaPct: number | null;
  marginOfSafetyEbitPct: number | null;
}

export interface UnitBreakEvenSummary {
  itemName: string;
  unitLabel: string;
  frequencyLabel: string;
  plannedYear1Volume: number;
  bepEbitdaVolume: number | null;
  bepEbitVolume: number | null;
  effectiveUnitPriceIdr: number;
}

export type SwitchingStatus =
  | 'found'
  | 'always_feasible'
  | 'never_feasible'
  | 'not_applicable';

export interface SwitchingValueItem {
  key: 'revenue' | 'opex' | 'capex' | 'wacc';
  label: string;
  status: SwitchingStatus;
  /** Percentage delta from base case (e.g., -22.5 means -22.5%, +34.1 means +34.1%). For WACC, this is headroom (maxWacc - currentWacc). */
  deltaPct: number | null;
  /** For WACC, the exact maximum WACC %; for others, the resulting multiplier % (e.g. 77.5% of baseline) */
  thresholdValuePct: number | null;
  baselineDisplay: string;
  interpretation: string;
}

export interface BreakEvenAndSwitchingReport {
  yearlyRows: YearlyBreakEvenRow[];
  avgProjectedRevenue: number;
  avgBepEbitdaRevenue: number | null;
  avgBepEbitRevenue: number | null;
  avgMarginOfSafetyEbitdaPct: number | null;
  avgMarginOfSafetyEbitPct: number | null;
  unitSummary: UnitBreakEvenSummary | null;
  switchingValues: SwitchingValueItem[];
}

function solveBisection(
  fn: (x: number) => number,
  lo: number,
  hi: number,
  iterations = 52,
): number {
  let a = lo;
  let b = hi;
  let fa = fn(a);

  for (let i = 0; i < iterations; i++) {
    const mid = (a + b) / 2;
    const fmid = fn(mid);
    if (Math.abs(fmid) < 1e-4 || Math.abs(b - a) < 1e-7) {
      return mid;
    }
    if ((fa >= 0 && fmid >= 0) || (fa < 0 && fmid < 0)) {
      a = mid;
      fa = fmid;
    } else {
      b = mid;
    }
  }
  return (a + b) / 2;
}

export function computeBreakEvenAndSwitching(
  state: ProjectState,
  baseResult?: FeasibilityResult,
): BreakEvenAndSwitchingReport {
  const result = baseResult ?? calculateFeasibility(state);
  const enableRevShare = Boolean(state.general.enableRevenueSharing);
  const revSharePct = enableRevShare
    ? Math.max(0, Math.min(100, state.general.revenueSharingRate ?? 0))
    : 0;
  const cmRatio = 1 - revSharePct / 100;

  const operatingRows = result.cashFlows.filter((cf) => cf.yearIndex >= 1);
  const yearlyRows: YearlyBreakEvenRow[] = operatingRows.map((cf) => {
    const fixedOpex = Math.max(0, cf.totalOpex - cf.revenueSharing);
    const bepEbitdaRevenue = cmRatio > 1e-6 ? fixedOpex / cmRatio : null;
    const bepEbitRevenue = cmRatio > 1e-6 ? (fixedOpex + cf.depreciation) / cmRatio : null;
    const marginOfSafetyEbitdaPct =
      cf.totalRevenue > 1e-6 && bepEbitdaRevenue !== null
        ? ((cf.totalRevenue - bepEbitdaRevenue) / cf.totalRevenue) * 100
        : null;
    const marginOfSafetyEbitPct =
      cf.totalRevenue > 1e-6 && bepEbitRevenue !== null
        ? ((cf.totalRevenue - bepEbitRevenue) / cf.totalRevenue) * 100
        : null;

    return {
      yearIndex: cf.yearIndex,
      calendarYear: cf.calendarYear,
      projectedRevenue: cf.totalRevenue,
      fixedOpex,
      depreciation: cf.depreciation,
      revenueSharingRatePct: revSharePct,
      bepEbitdaRevenue,
      bepEbitRevenue,
      marginOfSafetyEbitdaPct,
      marginOfSafetyEbitPct,
    };
  });

  const count = yearlyRows.length || 1;
  const avgProjectedRevenue =
    yearlyRows.reduce((sum, r) => sum + r.projectedRevenue, 0) / count;
  const validEbitdaBeps = yearlyRows
    .map((r) => r.bepEbitdaRevenue)
    .filter((v): v is number => v !== null);
  const validEbitBeps = yearlyRows
    .map((r) => r.bepEbitRevenue)
    .filter((v): v is number => v !== null);

  const avgBepEbitdaRevenue =
    validEbitdaBeps.length > 0
      ? validEbitdaBeps.reduce((s, v) => s + v, 0) / validEbitdaBeps.length
      : null;
  const avgBepEbitRevenue =
    validEbitBeps.length > 0
      ? validEbitBeps.reduce((s, v) => s + v, 0) / validEbitBeps.length
      : null;

  const avgMarginOfSafetyEbitdaPct =
    avgProjectedRevenue > 1e-6 && avgBepEbitdaRevenue !== null
      ? ((avgProjectedRevenue - avgBepEbitdaRevenue) / avgProjectedRevenue) * 100
      : null;
  const avgMarginOfSafetyEbitPct =
    avgProjectedRevenue > 1e-6 && avgBepEbitRevenue !== null
      ? ((avgProjectedRevenue - avgBepEbitRevenue) / avgProjectedRevenue) * 100
      : null;

  // Unit-based BEP summary (if project has unit_price revenue items with positive Year 1 volume)
  let unitSummary: UnitBreakEvenSummary | null = null;
  const unitItems = state.revenues.filter(
    (r) =>
      r.inputMode === 'unit_price' &&
      (r.yearlyVolumes?.[0] ?? 0) > 0 &&
      (r.unitPrice ?? 0) > 0,
  );
  if (unitItems.length > 0 && yearlyRows[0]) {
    const primary = unitItems[0];
    const year1Row = yearlyRows[0];
    const freqMult = getFrequencyMultiplier(primary.unitFrequency);
    const fxMult = getCurrencyMultiplier(primary.currency, state.general);
    const plannedVolPerFreq = primary.yearlyVolumes?.[0] ?? 0;
    const effectivePricePerUnitIdr = (primary.unitPrice ?? 0) * fxMult;
    const primaryYear1Share =
      year1Row.projectedRevenue > 1e-6
        ? (plannedVolPerFreq * freqMult * effectivePricePerUnitIdr) / year1Row.projectedRevenue
        : 1;

    if (effectivePricePerUnitIdr > 0 && freqMult > 0 && primaryYear1Share > 0) {
      const bepEbitdaVol =
        year1Row.bepEbitdaRevenue !== null
          ? (year1Row.bepEbitdaRevenue * primaryYear1Share) /
            (effectivePricePerUnitIdr * freqMult)
          : null;
      const bepEbitVol =
        year1Row.bepEbitRevenue !== null
          ? (year1Row.bepEbitRevenue * primaryYear1Share) /
            (effectivePricePerUnitIdr * freqMult)
          : null;

      unitSummary = {
        itemName: primary.name || 'Produk Utama',
        unitLabel: primary.unitLabel?.trim() || 'unit',
        frequencyLabel: getFrequencyShortLabel(primary.unitFrequency),
        plannedYear1Volume: plannedVolPerFreq,
        bepEbitdaVolume: bepEbitdaVol,
        bepEbitVolume: bepEbitVol,
        effectiveUnitPriceIdr: effectivePricePerUnitIdr,
      };
    }
  }

  // Switching Values (NPV = 0)
  const switchingValues: SwitchingValueItem[] = [];

  // 1. Revenue switching value (multiplier in [0, 5])
  {
    const fRev = (m: number) => calculateFeasibility(state, { revenueMultiplier: m }).npv;
    const fZero = fRev(0);
    const fMax = fRev(5);
    if (fZero >= 0) {
      switchingValues.push({
        key: 'revenue',
        label: 'Batas Penurunan Pendapatan',
        status: 'always_feasible',
        deltaPct: -100,
        thresholdValuePct: 0,
        baselineDisplay: '100% rencana',
        interpretation:
          'NPV tetap positif bahkan jika pendapatan operasional turun hingga 100% (didukung nilai sisa / modal kembali).',
      });
    } else if (fMax < 0) {
      switchingValues.push({
        key: 'revenue',
        label: 'Target Kenaikan Pendapatan',
        status: 'never_feasible',
        deltaPct: null,
        thresholdValuePct: null,
        baselineDisplay: '100% rencana',
        interpretation:
          'Pendapatan perlu naik lebih dari +400% untuk mencapai titik impas NPV = 0.',
      });
    } else {
      const rootMult = solveBisection(fRev, 0, 5);
      const deltaPct = (rootMult - 1) * 100;
      const isCurrentlyPositive = result.npv >= 0;
      switchingValues.push({
        key: 'revenue',
        label: isCurrentlyPositive
          ? 'Batas Penurunan Pendapatan'
          : 'Kenaikan Pendapatan Minimal',
        status: 'found',
        deltaPct,
        thresholdValuePct: rootMult * 100,
        baselineDisplay: '100% rencana',
        interpretation:
          deltaPct < 0
            ? `Pendapatan masih aman turun hingga ${Math.abs(deltaPct).toFixed(1)}% sebelum NPV menyentuh Rp 0.`
            : `Pendapatan harus naik minimal +${deltaPct.toFixed(1)}% agar proyek mencapai titik impas NPV = 0.`,
      });
    }
  }

  // 2. OpEx switching value (multiplier in [0, 5])
  {
    const fOpex = (m: number) => calculateFeasibility(state, { opexMultiplier: m }).npv;
    const hasOpex = result.totalOpexNominal - result.totalRevenueSharingNominal > 1e-6;
    if (!hasOpex) {
      switchingValues.push({
        key: 'opex',
        label: 'Batas Kenaikan Biaya Ops',
        status: 'not_applicable',
        deltaPct: null,
        thresholdValuePct: null,
        baselineDisplay: 'Rp 0',
        interpretation: 'Tidak ada item biaya operasional tetap untuk diuji.',
      });
    } else {
      const fZero = fOpex(0);
      const fMax = fOpex(5);
      if (fZero < 0) {
        switchingValues.push({
          key: 'opex',
          label: 'Batas Penghematan Biaya Ops',
          status: 'never_feasible',
          deltaPct: null,
          thresholdValuePct: null,
          baselineDisplay: '100% rencana',
          interpretation:
            'Meskipun biaya operasional ditekan hingga 0%, proyek masih belum mencapai NPV = 0.',
        });
      } else if (fMax >= 0) {
        switchingValues.push({
          key: 'opex',
          label: 'Batas Kenaikan Biaya Ops',
          status: 'always_feasible',
          deltaPct: 400,
          thresholdValuePct: 500,
          baselineDisplay: '100% rencana',
          interpretation:
            'Proyek sangat tahan biaya: NPV tetap positif hingga kenaikan biaya operasional +400%.',
        });
      } else {
        const rootMult = solveBisection(fOpex, 0, 5);
        const deltaPct = (rootMult - 1) * 100;
        switchingValues.push({
          key: 'opex',
          label:
            deltaPct >= 0
              ? 'Batas Kenaikan Biaya Ops'
              : 'Penghematan Biaya Ops Minimal',
          status: 'found',
          deltaPct,
          thresholdValuePct: rootMult * 100,
          baselineDisplay: '100% rencana',
          interpretation:
            deltaPct >= 0
              ? `Biaya operasional boleh membengkak hingga +${deltaPct.toFixed(1)}% sebelum NPV menyentuh Rp 0.`
              : `Biaya operasional perlu dihemat minimal ${Math.abs(deltaPct).toFixed(1)}% agar NPV mencapai Rp 0.`,
        });
      }
    }
  }

  // 3. CapEx switching value (multiplier in [0, 5])
  {
    const hasCapex = state.investments.some(
      (inv) =>
        (inv.timingMode === 'upfront' && inv.upfrontAmount > 0) ||
        (inv.timingMode === 'staged' && inv.stagedAmounts.some((a) => a > 0)),
    );
    if (!hasCapex) {
      switchingValues.push({
        key: 'capex',
        label: 'Batas Kenaikan Investasi (CapEx)',
        status: 'not_applicable',
        deltaPct: null,
        thresholdValuePct: null,
        baselineDisplay: 'Rp 0',
        interpretation: 'Tidak ada item investasi/CapEx yang tercatat untuk diuji.',
      });
    } else {
      const fCapex = (m: number) => calculateFeasibility(state, { capexMultiplier: m }).npv;
      const fZero = fCapex(0);
      const fMax = fCapex(5);
      if (fZero < 0) {
        switchingValues.push({
          key: 'capex',
          label: 'Batas Penurunan Investasi (CapEx)',
          status: 'never_feasible',
          deltaPct: null,
          thresholdValuePct: null,
          baselineDisplay: '100% rencana',
          interpretation:
            'Meskipun CapEx ditekan menjadi Rp 0, arus kas operasional belum cukup menutup modal kerja/WACC.',
        });
      } else if (fMax >= 0) {
        switchingValues.push({
          key: 'capex',
          label: 'Batas Kenaikan Investasi (CapEx)',
          status: 'always_feasible',
          deltaPct: 400,
          thresholdValuePct: 500,
          baselineDisplay: '100% rencana',
          interpretation:
            'NPV tetap positif meskipun total belanja modal (CapEx) naik hingga +400%.',
        });
      } else {
        const rootMult = solveBisection(fCapex, 0, 5);
        const deltaPct = (rootMult - 1) * 100;
        switchingValues.push({
          key: 'capex',
          label:
            deltaPct >= 0
              ? 'Batas Kenaikan Investasi (CapEx)'
              : 'Penurunan Investasi (CapEx) Minimal',
          status: 'found',
          deltaPct,
          thresholdValuePct: rootMult * 100,
          baselineDisplay: '100% rencana',
          interpretation:
            deltaPct >= 0
              ? `Belanja modal (CapEx) boleh naik hingga +${deltaPct.toFixed(1)}% sebelum NPV turun ke Rp 0.`
              : `Belanja modal (CapEx) perlu diefisienkan minimal ${Math.abs(deltaPct).toFixed(1)}% agar NPV = 0.`,
        });
      }
    }
  }

  // 4. Max WACC switching value
  {
    const currentWacc = state.general.discountRate;
    const fWacc = (ratePct: number) =>
      calculateFeasibility(state, { discountRateOverridePct: ratePct }).npv;

    // Bracket scan [0, 300]
    let bracketLo: number | null = null;
    let bracketHi: number | null = null;
    let prevR = 0;
    let prevF = fWacc(0);

    for (let r = 2; r <= 300; r += 2) {
      const currF = fWacc(r);
      if ((prevF >= 0 && currF < 0) || (prevF <= 0 && currF > 0)) {
        bracketLo = prevR;
        bracketHi = r;
        break;
      }
      prevR = r;
      prevF = currF;
    }

    if (bracketLo !== null && bracketHi !== null) {
      const maxWacc = solveBisection(fWacc, bracketLo, bracketHi);
      const headroom = maxWacc - currentWacc;
      switchingValues.push({
        key: 'wacc',
        label: 'Batas Maksimal WACC',
        status: 'found',
        deltaPct: headroom,
        thresholdValuePct: maxWacc,
        baselineDisplay: `${currentWacc.toFixed(1)}%`,
        interpretation:
          headroom >= 0
            ? `WACC masih aman naik hingga ${maxWacc.toFixed(1)}% (+${headroom.toFixed(1)}% dari ${currentWacc.toFixed(1)}% saat ini).`
            : `Agar layak pada proyeksi saat ini, WACC maksimal harus di bawah ${maxWacc.toFixed(1)}%.`,
      });
    } else if (fWacc(300) >= 0) {
      switchingValues.push({
        key: 'wacc',
        label: 'Batas Maksimal WACC',
        status: 'always_feasible',
        deltaPct: 300 - currentWacc,
        thresholdValuePct: 300,
        baselineDisplay: `${currentWacc.toFixed(1)}%`,
        interpretation: 'NPV tetap positif bahkan hingga tingkat diskonto/WACC > 300%.',
      });
    } else {
      switchingValues.push({
        key: 'wacc',
        label: 'Batas Maksimal WACC',
        status: 'never_feasible',
        deltaPct: null,
        thresholdValuePct: null,
        baselineDisplay: `${currentWacc.toFixed(1)}%`,
        interpretation:
          'Pada tingkat diskonto 0% sekalipun, arus kas bersih masih menghasilkan NPV negatif.',
      });
    }
  }

  return {
    yearlyRows,
    avgProjectedRevenue,
    avgBepEbitdaRevenue,
    avgBepEbitRevenue,
    avgMarginOfSafetyEbitdaPct,
    avgMarginOfSafetyEbitPct,
    unitSummary,
    switchingValues,
  };
}

// ============================================================================
// 2. Tornado Diagram & 2D Sensitivity Matrix
// ============================================================================

export type TornadoCategory = 'revenue' | 'opex' | 'capex' | 'wacc';

export interface TornadoDriverItem {
  id: string;
  label: string;
  category: TornadoCategory;
  baseNpv: number;
  npvAtMinus: number;
  npvAtPlus: number;
  lowNpv: number;
  highNpv: number;
  /** Signed offsets relative to baseNpv for diverging horizontal bar chart */
  lowDelta: number;
  highDelta: number;
  spread: number;
}

export function computeTornadoAnalysis(
  state: ProjectState,
  deltaPct = 20,
  baseResult?: FeasibilityResult,
): TornadoDriverItem[] {
  const base = baseResult ?? calculateFeasibility(state);
  const baseNpv = base.npv;
  const minusMult = Math.max(0, 1 - deltaPct / 100);
  const plusMult = 1 + deltaPct / 100;

  const drivers: TornadoDriverItem[] = [];

  const pushDriver = (
    id: string,
    label: string,
    category: TornadoCategory,
    npvAtMinus: number,
    npvAtPlus: number,
  ) => {
    const lowNpv = Math.min(npvAtMinus, npvAtPlus);
    const highNpv = Math.max(npvAtMinus, npvAtPlus);
    const spread = highNpv - lowNpv;
    if (spread <= 1e-3) return;
    drivers.push({
      id,
      label,
      category,
      baseNpv,
      npvAtMinus,
      npvAtPlus,
      lowNpv,
      highNpv,
      lowDelta: lowNpv - baseNpv,
      highDelta: highNpv - baseNpv,
      spread,
    });
  };

  for (const rev of state.revenues) {
    const minus = calculateFeasibility(state, {
      itemRevenueMultipliers: { [rev.id]: minusMult },
    }).npv;
    const plus = calculateFeasibility(state, {
      itemRevenueMultipliers: { [rev.id]: plusMult },
    }).npv;
    pushDriver(`rev-${rev.id}`, `Pendapatan: ${rev.name || 'Sumber'}`, 'revenue', minus, plus);
  }

  for (const opex of state.opex) {
    const minus = calculateFeasibility(state, {
      itemOpexMultipliers: { [opex.id]: minusMult },
    }).npv;
    const plus = calculateFeasibility(state, {
      itemOpexMultipliers: { [opex.id]: plusMult },
    }).npv;
    pushDriver(`opex-${opex.id}`, `Biaya: ${opex.name || 'OpEx'}`, 'opex', minus, plus);
  }

  // CapEx aggregate
  {
    const minus = calculateFeasibility(state, { capexMultiplier: minusMult }).npv;
    const plus = calculateFeasibility(state, { capexMultiplier: plusMult }).npv;
    pushDriver('capex-total', 'Total Investasi (CapEx)', 'capex', minus, plus);
  }

  // WACC relative +-deltaPct (minimum 0%)
  if (state.general.discountRate > 0) {
    const waccMinus = Math.max(0, state.general.discountRate * minusMult);
    const waccPlus = state.general.discountRate * plusMult;
    const minus = calculateFeasibility(state, { discountRateOverridePct: waccMinus }).npv;
    const plus = calculateFeasibility(state, { discountRateOverridePct: waccPlus }).npv;
    pushDriver('wacc-rate', 'Tingkat Diskonto (WACC)', 'wacc', minus, plus);
  }

  return drivers.sort((a, b) => b.spread - a.spread);
}

export type MatrixMode = 'revenue_vs_opex' | 'revenue_vs_wacc';

export interface SensitivityMatrixCell {
  rowValue: number;
  colValue: number;
  npv: number;
  irr: number | null;
  overallFeasible: boolean;
  isBaseCase: boolean;
}

export interface SensitivityMatrix2D {
  mode: MatrixMode;
  rowLabel: string;
  colLabel: string;
  rowValues: number[]; // Revenue deltas e.g. [-20, -10, 0, 10, 20]
  colValues: number[]; // OpEx deltas OR absolute WACC %
  cells: SensitivityMatrixCell[][];
}

export function computeSensitivityMatrix2D(
  state: ProjectState,
  mode: MatrixMode = 'revenue_vs_opex',
): SensitivityMatrix2D {
  const revDeltas = [-20, -10, 0, 10, 20];

  if (mode === 'revenue_vs_opex') {
    const opexDeltas = [-20, -10, 0, 10, 20];
    const cells = revDeltas.map((revDelta) =>
      opexDeltas.map((opexDelta) => {
        const res = calculateFeasibility(state, {
          revenueMultiplier: 1 + revDelta / 100,
          opexMultiplier: 1 + opexDelta / 100,
        });
        return {
          rowValue: revDelta,
          colValue: opexDelta,
          npv: res.npv,
          irr: res.irr.value,
          overallFeasible: res.overallFeasible,
          isBaseCase: revDelta === 0 && opexDelta === 0,
        };
      }),
    );

    return {
      mode,
      rowLabel: 'Perubahan Pendapatan',
      colLabel: 'Perubahan Biaya Ops',
      rowValues: revDeltas,
      colValues: opexDeltas,
      cells,
    };
  }

  // revenue_vs_wacc: WACC offsets -4%, -2%, 0%, +2%, +4% around current WACC (clamped >= 0)
  const baseWacc = state.general.discountRate;
  const waccOffsets = [-4, -2, 0, 2, 4];
  const colValues = waccOffsets.map((off) =>
    Number(Math.max(0, baseWacc + off).toFixed(2)),
  );

  const cells = revDeltas.map((revDelta) =>
    waccOffsets.map((off, colIdx) => {
      const waccPct = colValues[colIdx];
      const res = calculateFeasibility(state, {
        revenueMultiplier: 1 + revDelta / 100,
        discountRateOverridePct: waccPct,
      });
      return {
        rowValue: revDelta,
        colValue: waccPct,
        npv: res.npv,
        irr: res.irr.value,
        overallFeasible: res.overallFeasible,
        isBaseCase: revDelta === 0 && off === 0,
      };
    }),
  );

  return {
    mode,
    rowLabel: 'Perubahan Pendapatan',
    colLabel: 'Tingkat Diskonto (WACC)',
    rowValues: revDeltas,
    colValues,
    cells,
  };
}
