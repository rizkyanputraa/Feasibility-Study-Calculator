import type { ExchangeRateSourceInput } from './currencies.ts';
import type { CurrencyCode } from '../types/feasibility.ts';
import {
  CURRENCY_META,
  normalizeCurrencyCode,
  resolveCurrencyRateToIdr,
} from './currencies.ts';

export function formatRupiah(value: number, options?: { compact?: boolean; withDecimals?: boolean }): string {
  if (!Number.isFinite(value)) return 'Rp 0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (options?.compact) {
    if (abs >= 1_000_000_000_000) {
      return `${sign}Rp ${(abs / 1_000_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} T`;
    }
    if (abs >= 1_000_000_000) {
      return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
    }
    if (abs >= 1_000_000) {
      return `${sign}Rp ${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Jt`;
    }
    if (abs >= 1_000) {
      return `${sign}Rp ${(abs / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} Rb`;
    }
  }

  const formatted = Math.round(abs).toLocaleString('id-ID', {
    minimumFractionDigits: options?.withDecimals ? 2 : 0,
    maximumFractionDigits: options?.withDecimals ? 2 : 0,
  });
  return `${sign}Rp ${formatted}`;
}

export function formatCurrency(
  value: number,
  currency: CurrencyCode,
  options?: { compact?: boolean; withDecimals?: boolean },
): string {
  const code = normalizeCurrencyCode(currency);
  if (code === 'IDR') {
    return formatRupiah(value, options);
  }

  const meta = CURRENCY_META[code];
  if (!Number.isFinite(value)) return `${meta.symbol}0`;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (options?.compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}${meta.symbol}${(abs / 1_000_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${meta.symbol}${(abs / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${meta.symbol}${(abs / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
    }
  }

  const hasFraction = Math.abs(abs - Math.round(abs)) > 1e-4;
  const useDecimals = options?.withDecimals ?? (code !== 'JPY' && hasFraction);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: useDecimals ? 2 : 0,
    maximumFractionDigits: useDecimals ? 2 : 0,
  });
  return `${sign}${meta.symbol}${formatted}`;
}

export function formatUsd(value: number, options?: { compact?: boolean; withDecimals?: boolean }): string {
  return formatCurrency(value, 'USD', options);
}

export function formatDisplayCurrency(
  amountInIdr: number,
  currency: CurrencyCode,
  rateSource: ExchangeRateSourceInput = 16_000,
  options?: { compact?: boolean; withDecimals?: boolean },
): string {
  const code = normalizeCurrencyCode(currency);
  if (code === 'IDR') {
    return formatRupiah(amountInIdr, options);
  }
  const rateToIdr = resolveCurrencyRateToIdr(code, rateSource);
  return formatCurrency(amountInIdr / rateToIdr, code, options);
}

export function formatNumberID(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPercent(value: number | null, decimals = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatIndex(value: number | null, decimals = 2): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}x`;
}

export function parseNumericInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatInputThousands(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('id-ID');
}
