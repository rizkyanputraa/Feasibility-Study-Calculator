import type {
  InvestmentItem,
  OperatingLineItem,
  UnitFrequency,
} from '../types/feasibility.ts';
import { ensureMinArrayLength } from './feasibilityEngine.ts';

export function getFrequencyMultiplier(freq?: UnitFrequency): number {
  if (freq === 'monthly') return 12;
  if (freq === 'daily') return 365;
  return 1;
}

export function getFrequencyShortLabel(freq?: UnitFrequency): string {
  if (freq === 'monthly') return 'bln';
  if (freq === 'daily') return 'hari';
  return 'thn';
}

export function computeOperatingValuesFromUnits(
  volumes: number[],
  unitPrice: number,
  frequency: UnitFrequency | undefined,
  duration: number,
): number[] {
  const safePrice = Number.isFinite(unitPrice) ? Math.max(0, unitPrice) : 0;
  const mult = getFrequencyMultiplier(frequency);
  const sized = ensureMinArrayLength(volumes, duration, volumes[0] ?? 0);
  return sized.map((vol) => {
    const safeVol = Number.isFinite(vol) ? Math.max(0, vol) : 0;
    return Math.round(safeVol * safePrice * mult);
  });
}

export function computeInvestmentAmountsFromUnits(
  quantities: number[],
  unitPrice: number,
  duration: number,
): number[] {
  const safePrice = Number.isFinite(unitPrice) ? Math.max(0, unitPrice) : 0;
  const sized = ensureMinArrayLength(quantities, duration + 1, 0);
  return sized.map((qty) => {
    const safeQty = Number.isFinite(qty) ? Math.max(0, qty) : 0;
    return Math.round(safeQty * safePrice);
  });
}

export function resizeOperatingItemForDuration(
  item: OperatingLineItem,
  duration: number,
): OperatingLineItem {
  const nextCustomRates = ensureMinArrayLength(
    item.customEscalationRates,
    duration,
    item.fixedEscalationRate ?? 0,
  );

  if (item.inputMode === 'unit_price') {
    const volumes = ensureMinArrayLength(
      item.yearlyVolumes ?? [],
      duration,
      item.yearlyVolumes?.[0] ?? 0,
    );
    const yearlyValues = computeOperatingValuesFromUnits(
      volumes,
      item.unitPrice ?? 0,
      item.unitFrequency,
      duration,
    );
    return {
      ...item,
      yearlyVolumes: volumes,
      yearlyValues,
      customEscalationRates: nextCustomRates,
    };
  }

  return {
    ...item,
    yearlyValues: ensureMinArrayLength(item.yearlyValues, duration, item.yearlyValues[0] ?? 0),
    customEscalationRates: nextCustomRates,
  };
}

export function resizeInvestmentItemForDuration(
  item: InvestmentItem,
  duration: number,
): InvestmentItem {
  if (item.inputMode === 'unit_price') {
    const stagedQuantities = ensureMinArrayLength(
      item.stagedQuantities ?? [],
      duration + 1,
      0,
    );
    return {
      ...item,
      stagedQuantities,
      stagedAmounts: computeInvestmentAmountsFromUnits(
        stagedQuantities,
        item.unitPrice ?? 0,
        duration,
      ),
    };
  }

  return {
    ...item,
    stagedAmounts: ensureMinArrayLength(item.stagedAmounts, duration + 1, 0),
  };
}
