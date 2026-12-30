import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { ACCOUNT_STATUSES, type AccountStatus } from './settlement-account-contract';

export interface AccountQuery {
  status?: AccountStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseAccountQuery(params: URLSearchParams): AccountQuery {
  const query: AccountQuery = parsePaging(params, 20);
  const status = ACCOUNT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const accountListApiPath = ({ status, page, size }: AccountQuery): string =>
  `/api/v1/tenant/settlement-accounts${toQueryString({ status, page, size })}`;
