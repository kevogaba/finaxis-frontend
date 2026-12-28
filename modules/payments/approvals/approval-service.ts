import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { paymentApprovalCountSchema, paymentApprovalPageSchema } from './approval-contract';
import {
  PAYMENT_APPROVALS_API,
  paymentApprovalsApiPath,
  type PaymentApprovalQuery,
} from './approval-query';

/** What waits for a decision: what holds up a teller first, then the oldest. */
export const listPaymentApprovals = (query: PaymentApprovalQuery) =>
  apiGet(paymentApprovalsApiPath(query), paymentApprovalPageSchema);

/** How many wait for the reader. Ask it only of a holder of one of `decidableKinds`. */
export async function countPaymentApprovals(): Promise<number> {
  const { total } = await apiGet(
    `${PAYMENT_APPROVALS_API}/pending-count`,
    paymentApprovalCountSchema,
  );
  return total;
}
