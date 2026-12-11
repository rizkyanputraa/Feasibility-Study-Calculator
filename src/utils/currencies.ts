import type {
  CurrencyCode,
  ForeignCurrencyCode,
  GeneralParams,
} from '../types/feasibility.ts';

export const FOREIGN_CURRENCIES: readonly ForeignCurrencyCode[] = [
  'USD',
  'EUR',
  'SGD',
  'GBP',
  'JPY',
  'AUD',
  'CNY',
  'MYR',
];

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'IDR',
  ...FOREIGN_CURRENCIES,
];

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  shortLabel: string;
  defaultRateToIdr: number;
  locale: string;
}

export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  IDR: {
    code: 'IDR',
    symbol: 'Rp',
    name: 'Rupiah Indonesia',
    shortLabel: 'IDR (Rp)',
    defaultRateToIdr: 1,
    locale: 'id-ID',
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    shortLabel: 'USD ($)',
    defaultRateToIdr: 16_000,
    locale: 'en-US',
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    shortLabel: 'EUR (€)',
    defaultRateToIdr: 17_200,
    locale: 'en-US',
  },
  SGD: {
    code: 'SGD',
    symbol: 'S$',
    name: 'Dolar Singapura',
    shortLabel: 'SGD (S$)',
    defaultRateToIdr: 11_900,
    locale: 'en-US',
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    name: 'Pound Sterling',
    shortLabel: 'GBP (£)',
    defaultRateToIdr: 20_300,
    locale: 'en-US',
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    name: 'Yen Jepang',
    shortLabel: 'JPY (¥)',
    defaultRateToIdr: 105,
    locale: 'en-US',
  },
  AUD: {
    code: 'AUD',
    symbol: 'A$',
    name: 'Dolar Australia',
    shortLabel: 'AUD (A$)',
    defaultRateToIdr: 10_400,
    locale: 'en-US',
  },
  CNY: {
    code: 'CNY',
    symbol: 'CN¥',
    name: 'Yuan Tiongkok',
    shortLabel: 'CNY (CN¥)',
    defaultRateToIdr: 2_200,
    locale: 'en-US',
  },
  MYR: {
    code: 'MYR',
    symbol: 'RM',
    name: 'Ringgit Malaysia',
    shortLabel: 'MYR (RM)',
    defaultRateToIdr: 3_600,
    locale: 'en-US',
  },
};

export const DEFAULT_EXCHANGE_RATES: Record<ForeignCurrencyCode, number> = {
  USD: CURRENCY_META.USD.defaultRateToIdr,
  EUR: CURRENCY_META.EUR.defaultRateToIdr,
  SGD: CURRENCY_META.SGD.defaultRateToIdr,
  GBP: CURRENCY_META.GBP.defaultRateToIdr,
  JPY: CURRENCY_META.JPY.defaultRateToIdr,
  AUD: CURRENCY_META.AUD.defaultRateToIdr,
  CNY: CURRENCY_META.CNY.defaultRateToIdr,
  MYR: CURRENCY_META.MYR.defaultRateToIdr,
};

export type ExchangeRateSourceInput =
  | number
  | Partial<Pick<GeneralParams, 'usdToIdrRate' | 'exchangeRates'>>
  | undefined;

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

export function isForeignCurrency(value: unknown): value is ForeignCurrencyCode {
  return typeof value === 'string' && (FOREIGN_CURRENCIES as readonly string[]).includes(value);
}

export function normalizeCurrencyCode(value: unknown): CurrencyCode {
  return isSupportedCurrency(value) ? value : 'IDR';
}

export function resolveExchangeRates(
  source?: ExchangeRateSourceInput,
): Record<ForeignCurrencyCode, number> {
  if (typeof source === 'number') {
    const validUsd = Number.isFinite(source) && source > 0 ? source : DEFAULT_EXCHANGE_RATES.USD;
    return {
      ...DEFAULT_EXCHANGE_RATES,
      USD: validUsd,
    };
  }

  const ratesMap = source?.exchangeRates;
  const legacyUsd =
    typeof source?.usdToIdrRate === 'number' &&
    Number.isFinite(source.usdToIdrRate) &&
    source.usdToIdrRate > 0
      ? source.usdToIdrRate
      : DEFAULT_EXCHANGE_RATES.USD;

  const resolved = { ...DEFAULT_EXCHANGE_RATES };
  for (const code of FOREIGN_CURRENCIES) {
    const candidate = ratesMap?.[code];
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
      resolved[code] = candidate;
    } else if (code === 'USD') {
      resolved.USD = legacyUsd;
    }
  }
  return resolved;
}

export function resolveCurrencyRateToIdr(
  currency: CurrencyCode | undefined,
  source?: ExchangeRateSourceInput,
): number {
  const code = normalizeCurrencyCode(currency);
  if (code === 'IDR') return 1;
  const rates = resolveExchangeRates(source);
  return rates[code];
}
