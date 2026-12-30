import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { TELLER_APPROVAL_STATUSES, type TellerApprovalStatus } from './teller-approval-contract';

export const TELLER_APPROVALS_API = '/api/v1/teller-approvals';

export interface TellerApprovalQuery {
  status?: TellerApprovalStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseTellerApprovalQuery(params: URLSearchParams): TellerApprovalQuery {
  const query: TellerApprovalQuery = parsePaging(params, 20);
  const status = TELLER_APPROVAL_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const tellerApprovalListApiPath = ({ status, page, size }: TellerApprovalQuery): string =>
  `${TELLER_APPROVALS_API}${toQueryString({ status, page, size })}`;
