import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { readFunctionalCurrency } from '../journals/account-options';
import { exchangeRatePageSchema, exchangeRateSchema, type ExchangeRate } from './rate-contract';
import { EXCHANGE_RATES, exchangeRatesApiPath, type RateFilters } from './rate-query';
import type { RateInForce } from './rate-rules';

/** One page of rates, newest proposal first (`exchange_rate.view`). */
export function listExchangeRates(query: RateFilters) {
  return apiGet(exchangeRatesApiPath(query), exchangeRatePageSchema);
}

/** One rate of any status. `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getExchangeRate = cache(async (rateId: string) =>
  apiGet(`${EXCHANGE_RATES}/${uuidSchema.parse(rateId)}`, exchangeRateSchema),
);

/**
 * The approved rate a pending one would replace: at most one per currency, type and day. The API has
 * no such lookup, so this is the list narrowed to that key, one row.
 */
export async function findRateInForce(
  rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>,
): Promise<RateInForce> {
  const day = fromWireDate(rate.rateDate);
  const read = await load(
    listExchangeRates({
      currency: rate.currencyCode,
      type: rate.rateType,
      status: 'APPROVED',
      from: day,
      to: day,
      page: 0,
      size: 1,
    }),
  );
  return read.ok ? { known: true, rate: read.value.items[0] ?? null } : { known: false };
}

/**
 * The functional currency for a holder of `exchange_rate.view`: the settings where they may read
 * them, else the one any existing rate is quoted in, else null (unknown).
 */
export async function functionalCurrencyForRates(holder: PermissionHolder): Promise<string | null> {
  const fromSettings = await readFunctionalCurrency(holder, null);
  if (fromSettings !== null) return fromSettings;
  const read = await load(
    listExchangeRates({
      currency: null,
      type: null,
      status: null,
      from: null,
      to: null,
      page: 0,
      size: 1,
    }),
  );
  return read.ok ? (read.value.items[0]?.functionalCurrencyCode ?? null) : null;
}
