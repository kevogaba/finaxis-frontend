import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { PAYOUT_ACCOUNT_STATUSES, type PayoutAccountStatus } from './payout-account-contract';

export interface PayoutAccountQuery {
  status?: PayoutAccountStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parsePayoutAccountQuery(params: URLSearchParams): PayoutAccountQuery {
  const query: PayoutAccountQuery = parsePaging(params, 20);
  const status = PAYOUT_ACCOUNT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const payoutAccountListApi = ({ status, page, size }: PayoutAccountQuery): string =>
  `/api/v1/member-payout-accounts${toQueryString({ status, page, size })}`;
