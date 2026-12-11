import type { ForeignCurrencyCode } from '../types/feasibility';
import { DEFAULT_EXCHANGE_RATES, FOREIGN_CURRENCIES } from './currencies';

export interface LiveExchangeRatesResponse {
  rates: Record<ForeignCurrencyCode, number>;
  source: string;
  updatedAt: string;
  fetchedAt: string;
  isFallback: boolean;
}

function normalizeRateRecord(raw: unknown): Record<ForeignCurrencyCode, number> {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_EXCHANGE_RATES };
  for (const code of FOREIGN_CURRENCIES) {
    const val = Number(obj[code]);
    if (Number.isFinite(val) && val > 0 && val <= 1_000_000) {
      out[code] = Math.round(val * 100) / 100;
    }
  }
  return out;
}

export async function fetchLiveExchangeRates(
  forceRefresh = false,
): Promise<LiveExchangeRatesResponse> {
  const query = forceRefresh ? '?refresh=1' : '';
  const response = await fetch(`/api/exchange-rates${query}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Gagal memuat kurs terkini (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as Partial<LiveExchangeRatesResponse>;
  return {
    rates: normalizeRateRecord(data.rates),
    source: typeof data.source === 'string' && data.source.trim() ? data.source : 'Kurs Pasar Terkini',
    updatedAt:
      typeof data.updatedAt === 'string' && data.updatedAt.trim()
        ? data.updatedAt
        : new Date().toISOString(),
    fetchedAt:
      typeof data.fetchedAt === 'string' && data.fetchedAt.trim()
        ? data.fetchedAt
        : new Date().toISOString(),
    isFallback: Boolean(data.isFallback),
  };
}
