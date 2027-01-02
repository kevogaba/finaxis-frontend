import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { approvalsApiPath, type ApprovalQuery } from '@/lib/approval-kinds';
import { loanApprovalCountSchema, loanApprovalPageSchema } from './loan-approval-contract';
import type { LoanApprovalKindId } from './loan-approval-rules';

const API = '/api/v1/loan-approvals';

/** What waits for a decision, the oldest first. */
export const listLoanApprovals = (query: ApprovalQuery<LoanApprovalKindId>) =>
  apiGet(approvalsApiPath(API, query), loanApprovalPageSchema);

/** How many wait for the reader. Ask it only of a holder of one of `decidableLoanKinds`. */
export async function countLoanApprovals(): Promise<number> {
  const { total } = await apiGet(`${API}/pending-count`, loanApprovalCountSchema);
  return total;
}
