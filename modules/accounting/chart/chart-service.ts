import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { ancestrySchema, glAccountPageSchema, glAccountSchema } from './chart-contract';
import type { ChartQuery } from './chart-query';

const CHART_PATH = '/api/v1/accounting/gl-accounts';

/** One page of the chart in code order. The cursor and the filters are sent only when set. */
export function listGlAccounts(query: ChartQuery) {
  return apiGet(
    `${CHART_PATH}${toQueryString({
      cursor: query.cursor ?? undefined,
      size: query.size,
      control: query.control === null ? undefined : String(query.control),
      status: query.status ?? undefined,
      account_class: query.accountClass ?? undefined,
      balance_watch: query.balanceWatch ?? undefined,
      q: query.search ?? undefined,
    })}`,
    glAccountPageSchema,
  );
}

/** One read per request: the record and its edit page share it. A malformed id rejects. */
export const getGlAccount = cache(async (accountId: string) => {
  const id = uuidSchema.parse(accountId);
  return await apiGet(`${CHART_PATH}/${id}`, glAccountSchema);
});

/** The account's ancestors, root first; bounded by the chart's maximum depth (6). */
export async function getAncestry(accountId: string) {
  const id = uuidSchema.parse(accountId);
  const { items } = await apiGet(`${CHART_PATH}/${id}/ancestry`, ancestrySchema);
  return items;
}
