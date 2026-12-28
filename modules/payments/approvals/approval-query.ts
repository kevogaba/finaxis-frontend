import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { uuidSchema } from '@/lib/api/wire';
import type { PaymentApprovalKindId } from './approval-rules';

export const PAYMENT_APPROVALS_API = '/api/v1/payment-approvals';

export interface PaymentApprovalQuery {
  kind?: PaymentApprovalKindId;
  branchId?: string;
  /** The reader's own requests, instead of everybody else's. */
  own?: true;
  page: number;
  size: number;
}

/** URL to validated query. A kind the reader may not decide is dropped: the platform refuses it. */
export function parsePaymentApprovalQuery(
  params: URLSearchParams,
  kinds: readonly PaymentApprovalKindId[],
): PaymentApprovalQuery {
  const query: PaymentApprovalQuery = parsePaging(params, 20);
  const kind = kinds.find((id) => id === params.get('type'));
  const branch = uuidSchema.safeParse(params.get('branch_id'));
  if (kind) query.kind = kind;
  if (branch.success) query.branchId = branch.data;
  if (params.get('own') === 'true') query.own = true;
  return query;
}

export const paymentApprovalsApiPath = ({
  kind,
  branchId,
  own,
  page,
  size,
}: PaymentApprovalQuery) =>
  `${PAYMENT_APPROVALS_API}${toQueryString({
    ...{ type: kind, branch_id: branchId, own: own && 'true', page, size },
  })}`;
