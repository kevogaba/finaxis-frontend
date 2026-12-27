import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import type { ApprovalKindId } from './approvals-rules';

export const APPROVALS_PATH = '/accounting/approvals';
const DEFAULT_APPROVALS_PAGE_SIZE = 20;

export interface ApprovalsQuery {
  kind: ApprovalKindId | null;
  page: number;
  size: number;
}

/** URL to validated query. A kind the reader may not approve is ignored: the platform refuses it. */
export const parseApprovalsQuery = (
  params: URLSearchParams,
  kinds: readonly ApprovalKindId[],
): ApprovalsQuery => ({
  kind: kinds.find((id) => id === params.get('type')) ?? null,
  ...parsePaging(params, DEFAULT_APPROVALS_PAGE_SIZE),
});

export const approvalsApiPath = ({ kind, page, size }: ApprovalsQuery) =>
  `/api/v1/accounting/approvals${toQueryString({ type: kind ?? undefined, page, size })}`;
