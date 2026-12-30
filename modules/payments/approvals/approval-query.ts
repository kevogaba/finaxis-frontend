import { approvalsApiPath, type ApprovalQuery } from '@/lib/approval-kinds';
import type { PaymentApprovalKindId } from './approval-rules';

export const PAYMENT_APPROVALS_API = '/api/v1/payment-approvals';

export type PaymentApprovalQuery = ApprovalQuery<PaymentApprovalKindId>;

export const paymentApprovalsApiPath = (query: PaymentApprovalQuery) =>
  approvalsApiPath(PAYMENT_APPROVALS_API, query);
