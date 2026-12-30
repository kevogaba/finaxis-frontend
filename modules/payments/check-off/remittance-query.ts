import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { DIFFERENCES, type Difference } from './remittance-contract';

export const REMITTANCES_API = '/api/v1/checkoff-remittances';

export const remittancesApi = (cycleId: string, size: number): string =>
  `${REMITTANCES_API}${toQueryString({ checkoff_cycle_id: cycleId, page: 0, size })}`;

export interface RemittanceLineQuery {
  difference?: Difference;
  /** Only who stays unpaid, in full or in part. */
  unpaid: boolean;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseRemittanceLineQuery(params: URLSearchParams): RemittanceLineQuery {
  const query: RemittanceLineQuery = {
    ...parsePaging(params, 20),
    unpaid: params.get('unpaid') === 'true',
  };
  const difference = DIFFERENCES.find((value) => value === params.get('result'));
  if (difference) query.difference = difference;
  return query;
}

export const remittanceLinesApi = (
  remittanceId: string,
  { difference, unpaid, page, size }: RemittanceLineQuery,
): string =>
  `${REMITTANCES_API}/${remittanceId}/lines${toQueryString({
    variance: difference,
    unpaid: unpaid ? 'true' : undefined,
    page,
    size,
  })}`;
