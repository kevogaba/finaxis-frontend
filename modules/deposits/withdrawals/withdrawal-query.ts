import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { WITHDRAWAL_STATUSES, type WithdrawalStatus } from './withdrawal-contract';

const WITHDRAWAL_PAGE_SIZE = 20;
export const WITHDRAWALS_API = '/api/v1/deposits/savings-withdrawals';

export interface WithdrawalQuery {
  accountId?: string;
  status?: WithdrawalStatus;
  page: number;
  size: number;
}

/** URL to validated query. */
export const parseWithdrawalQuery = (params: URLSearchParams): WithdrawalQuery => ({
  status: WITHDRAWAL_STATUSES.find((value) => value === params.get('status')),
  ...parsePaging(params, WITHDRAWAL_PAGE_SIZE),
});

export const withdrawalsApiPath = ({ accountId, status, page, size }: WithdrawalQuery): string =>
  `${WITHDRAWALS_API}${toQueryString({ savings_account_id: accountId, status, page, size })}`;
