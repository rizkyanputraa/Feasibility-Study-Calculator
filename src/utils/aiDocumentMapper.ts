import type {
  EscalationMode,
  InvestmentItem,
  OperatingLineItem,
  ProjectNotes,
  ProjectState,
  RiskLevel,
} from '../types/feasibility.ts';
import { resizeNumberArray } from './feasibilityEngine.ts';

export interface AiExtractedOperatingItem {
  name?: string;
  yearlyValues?: number[];
  escalationMode?: string;
  fixedEscalationRate?: number;
  customEscalationRates?: number[];
  hasManualPerYearEdits?: boolean;
}

export interface AiExtractedInvestmentItem {
  name?: string;
  timingMode?: string;
  upfrontAmount?: number;
  stagedAmounts?: number[];
  isDepreciable?: boolean;
  usefulLife?: number;
  salvageValue?: number;
}

export interface AiExtractedRiskItem {
  risk?: string;
  level?: string;
  mitigation?: string;
}

export interface AiExtractedPayload {
  summary?: string;
  warnings?: string[];
  general?: {
    projectName?: string;
    duration?: number;
    baseYear?: number;
    discountRate?: number;
    taxRate?: number;
    enableLossCarryForward?: boolean;
    initialWorkingCapital?: number;
    returnWorkingCapital?: boolean;
    enableRevenueSharing?: boolean;
    revenueSharingRate?: number;
  };
  revenues?: AiExtractedOperatingItem[];
  investments?: AiExtractedInvestmentItem[];
  opex?: AiExtractedOperatingItem[];
  notes?: {
    businessAssumptions?: string;
    targetMarket?: string;
    risks?: AiExtractedRiskItem[];
  };
}

export interface AiExtractionResult {
  projectState: ProjectState;
  summary: string;
  warnings: string[];
  detectedCounts: {
    revenues: number;
    investments: number;
    opex: number;
    risks: number;
  };
}

function toNonNegativeNumber(val: unknown, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, val);
}

function toBoundedNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function normalizeEscalationMode(mode: unknown): EscalationMode {
  if (mode === 'fixed' || mode === 'custom' || mode === 'none') {
    return mode;
  }
  return 'none';
}

function normalizeRiskLevel(level: unknown): RiskLevel {
  if (level === 'Rendah' || level === 'Sedang' || level === 'Tinggi') {
    return level;
  }
  if (typeof level === 'string') {
    const lower = level.toLowerCase();
    if (lower.includes('tinggi') || lower.includes('high')) return 'Tinggi';
    if (lower.includes('rendah') || lower.includes('low')) return 'Rendah';
  }
  return 'Sedang';
}

function normalizeOperatingItems(
  rawItems: AiExtractedOperatingItem[] | undefined,
  duration: number,
  prefix: string,
  fallbackName: string,
): OperatingLineItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [
      {
        id: `${prefix}-1`,
        name: fallbackName,
        yearlyValues: Array(duration).fill(0),
        hasManualPerYearEdits: false,
        applyEscalationToManual: false,
        escalationMode: 'none',
        fixedEscalationRate: 0,
        customEscalationRates: Array(duration).fill(0),
      },
    ];
  }

  return rawItems.map((raw, idx) => {
    const rawYearly = Array.isArray(raw.yearlyValues)
      ? raw.yearlyValues.map((v) => toNonNegativeNumber(v, 0))
      : [0];
    const firstVal = rawYearly[0] ?? 0;
    const yearlyValues = resizeNumberArray(rawYearly, duration, firstVal);

    // Check if the extracted values vary across years (explicit multi-year table)
    const hasDistinctYearlyValues =
      rawYearly.length > 1 &&
      rawYearly.slice(1, duration).some((v) => Math.abs(v - firstVal) > 1);

    let escalationMode = normalizeEscalationMode(raw.escalationMode);
    const fixedEscalationRate = toBoundedNumber(raw.fixedEscalationRate, 0, 200, 0);

    // Avoid double-escalating if the document already gave explicit year-by-year projections
    const hasManualPerYearEdits =
      typeof raw.hasManualPerYearEdits === 'boolean'
        ? raw.hasManualPerYearEdits
        : hasDistinctYearlyValues;

    let applyEscalationToManual = false;
    if (hasManualPerYearEdits && escalationMode !== 'none') {
      // Keep explicit yearly values intact without compounding escalation on top
      applyEscalationToManual = false;
    } else if (!hasManualPerYearEdits && fixedEscalationRate > 0 && escalationMode === 'none') {
      escalationMode = 'fixed';
    }

    const customRatesRaw = Array.isArray(raw.customEscalationRates)
      ? raw.customEscalationRates.map((v) => toBoundedNumber(v, -50, 200, 0))
      : [];
    const customEscalationRates = resizeNumberArray(
      customRatesRaw,
      duration,
      fixedEscalationRate,
    );
    if (customEscalationRates.length > 0) {
      customEscalationRates[0] = 0;
    }

    return {
      id: `${prefix}-${Date.now()}-${idx + 1}`,
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? raw.name.trim()
          : `${fallbackName} #${idx + 1}`,
      yearlyValues,
      hasManualPerYearEdits,
      applyEscalationToManual,
      escalationMode,
      fixedEscalationRate,
      customEscalationRates,
    };
  });
}

function normalizeInvestmentItems(
  rawItems: AiExtractedInvestmentItem[] | undefined,
  duration: number,
): InvestmentItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [
      {
        id: 'inv-1',
        name: 'Investasi Awal',
        timingMode: 'upfront',
        upfrontAmount: 0,
        stagedAmounts: Array(duration + 1).fill(0),
        isDepreciable: true,
        usefulLife: Math.min(5, duration),
        salvageValue: 0,
      },
    ];
  }

  return rawItems.map((raw, idx) => {
    const rawStaged = Array.isArray(raw.stagedAmounts)
      ? raw.stagedAmounts.map((v) => toNonNegativeNumber(v, 0))
      : [];
    const hasStagedAfterYear0 = rawStaged.slice(1).some((v) => v > 0);
    const timingMode =
      raw.timingMode === 'staged' || hasStagedAfterYear0 ? 'staged' : 'upfront';

    const upfrontAmount =
      timingMode === 'upfront'
        ? toNonNegativeNumber(raw.upfrontAmount, rawStaged[0] ?? 0)
        : toNonNegativeNumber(rawStaged[0], toNonNegativeNumber(raw.upfrontAmount, 0));

    const stagedSeed =
      rawStaged.length > 0 ? rawStaged : [upfrontAmount, ...Array(duration).fill(0)];
    const stagedAmounts = resizeNumberArray(stagedSeed, duration + 1, 0);

    const usefulLife = Math.max(
      1,
      Math.min(50, Math.round(toBoundedNumber(raw.usefulLife, 1, 50, duration))),
    );
    const isDepreciable =
      typeof raw.isDepreciable === 'boolean' ? raw.isDepreciable : true;
    const salvageValue = toNonNegativeNumber(raw.salvageValue, 0);

    return {
      id: `inv-${Date.now()}-${idx + 1}`,
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? raw.name.trim()
          : `Item Investasi #${idx + 1}`,
      timingMode,
      upfrontAmount,
      stagedAmounts,
      isDepreciable,
      usefulLife,
      salvageValue,
    };
  });
}

export function mapExtractedPayloadToProjectState(
  payload: AiExtractedPayload,
  fallbackFileName?: string,
): AiExtractionResult {
  const currentYear = new Date().getFullYear();
  const duration = Math.round(toBoundedNumber(payload.general?.duration, 1, 30, 5));
  const baseYear = Math.round(toBoundedNumber(payload.general?.baseYear, 1990, 2100, currentYear));
  const discountRate = toBoundedNumber(payload.general?.discountRate, 0, 200, 12);
  const taxRate = toBoundedNumber(payload.general?.taxRate, 0, 100, 22);
  const initialWorkingCapital = toNonNegativeNumber(payload.general?.initialWorkingCapital, 0);
  const returnWorkingCapital = Boolean(payload.general?.returnWorkingCapital);
  const enableLossCarryForward =
    typeof payload.general?.enableLossCarryForward === 'boolean'
      ? payload.general.enableLossCarryForward
      : true;

  const revenueSharingRate = toBoundedNumber(payload.general?.revenueSharingRate, 0, 100, 0);
  const enableRevenueSharing =
    typeof payload.general?.enableRevenueSharing === 'boolean'
      ? payload.general.enableRevenueSharing && revenueSharingRate >= 0
      : revenueSharingRate > 0;

  const defaultNameFromFile = fallbackFileName
    ? fallbackFileName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim()
    : 'Proyek Impor Dokumen';

  const projectName =
    typeof payload.general?.projectName === 'string' && payload.general.projectName.trim()
      ? payload.general.projectName.trim()
      : defaultNameFromFile || 'Proyek Impor Dokumen';

  const revenues = normalizeOperatingItems(
    payload.revenues,
    duration,
    'rev',
    'Sumber Pendapatan Utama',
  );
  const investments = normalizeInvestmentItems(payload.investments, duration);
  const opex = normalizeOperatingItems(
    payload.opex,
    duration,
    'opex',
    'Biaya Operasional Utama',
  );

  const notes: ProjectNotes = {
    businessAssumptions:
      typeof payload.notes?.businessAssumptions === 'string'
        ? payload.notes.businessAssumptions.trim()
        : '',
    targetMarket:
      typeof payload.notes?.targetMarket === 'string'
        ? payload.notes.targetMarket.trim()
        : '',
    risks: Array.isArray(payload.notes?.risks)
      ? payload.notes.risks
          .filter((r) => r && (r.risk || r.mitigation))
          .map((r, idx) => ({
            id: `risk-${Date.now()}-${idx + 1}`,
            risk: (r.risk ?? '').trim(),
            level: normalizeRiskLevel(r.level),
            mitigation: (r.mitigation ?? '').trim(),
          }))
      : [],
  };

  const warnings = Array.isArray(payload.warnings)
    ? payload.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];

  const summary =
    typeof payload.summary === 'string' && payload.summary.trim()
      ? payload.summary.trim()
      : `Berhasil mengekstrak data proyek "${projectName}" untuk periode ${duration} tahun.`;

  return {
    projectState: {
      general: {
        projectName,
        duration,
        baseYear,
        discountRate,
        taxRate,
        enableLossCarryForward,
        initialWorkingCapital,
        returnWorkingCapital,
        enableRevenueSharing,
        revenueSharingRate,
      },
      revenues,
      investments,
      opex,
      notes,
    },
    summary,
    warnings,
    detectedCounts: {
      revenues: Array.isArray(payload.revenues) ? payload.revenues.length : 0,
      investments: Array.isArray(payload.investments) ? payload.investments.length : 0,
      opex: Array.isArray(payload.opex) ? payload.opex.length : 0,
      risks: notes.risks.length,
    },
  };
}
