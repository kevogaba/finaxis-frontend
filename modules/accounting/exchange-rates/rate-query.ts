import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { toWireDate } from '@/lib/accounting/wire-date';
import {
  EXCHANGE_RATE_STATUSES,
  EXCHANGE_RATE_TYPES,
  type ReferenceTable,
} from '../reference-data';

export const EXCHANGE_RATES = '/api/v1/accounting/exchange-rates';
export const DEFAULT_RATE_PAGE_SIZE = 10;

/** What the rate list asks for. */
export interface RateFilters {
  currency: string | null;
  type: string | null;
  status: string | null;
  /** ISO `yyyy-MM-dd` bounds on the rate's date, inclusive; the wire takes `dd-MM-yyyy`. */
  from: string | null;
  to: string | null;
  page: number;
  size: number;
}

export interface RatesQuery extends RateFilters {
  /** The typed currency isn't three letters: it is not sent, and the field says so. */
  currencyInvalid: boolean;
  /** `to` is before `from`: both dates are dropped and the list shows a note. */
  rangeInverted: boolean;
}

const known = (table: ReferenceTable, value: string | null) =>
  table.find((entry) => entry.value === value)?.value ?? null;

/** An ISO calendar date, or `null` for anything else (including `2026-02-30`). */
function isoDate(value: string | null): string | null {
  if (value === null) return null;
  try {
    toWireDate(value);
    return value;
  } catch {
    return null;
  }
}

/** URL (`currency`, `type`, `status`, `from`, `to`, `page`, `size`) to the validated query. */
export function parseRatesQuery(params: URLSearchParams): RatesQuery {
  const typed = (params.get('currency') ?? '').trim().toUpperCase();
  const currency = /^[A-Z]{3}$/.test(typed) ? typed : null;
  const from = isoDate(params.get('from'));
  const to = isoDate(params.get('to'));
  // ISO dates compare as strings.
  const rangeInverted = from !== null && to !== null && to < from;
  return {
    ...parsePaging(params, DEFAULT_RATE_PAGE_SIZE),
    currency,
    type: known(EXCHANGE_RATE_TYPES, params.get('type')),
    status: known(EXCHANGE_RATE_STATUSES, params.get('status')),
    from: rangeInverted ? null : from,
    to: rangeInverted ? null : to,
    currencyInvalid: typed !== '' && currency === null,
    rangeInverted,
  };
}

export function exchangeRatesApiPath(query: RateFilters): string {
  return `${EXCHANGE_RATES}${toQueryString({
    currency_code: query.currency ?? undefined,
    rate_type: query.type ?? undefined,
    status: query.status ?? undefined,
    from: query.from === null ? undefined : toWireDate(query.from),
    to: query.to === null ? undefined : toWireDate(query.to),
    page: query.page,
    size: query.size,
  })}`;
}
