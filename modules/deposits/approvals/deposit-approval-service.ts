import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { approvalsApiPath, type ApprovalQuery } from '@/lib/approval-kinds';
import { depositApprovalCountSchema, depositApprovalPageSchema } from './deposit-approval-contract';
import type { DepositApprovalKindId } from './deposit-approval-rules';

const API = '/api/v1/deposits/approvals';

/** What waits for a decision, the oldest first. */
export const listDepositApprovals = (query: ApprovalQuery<DepositApprovalKindId>) =>
  apiGet(approvalsApiPath(API, query), depositApprovalPageSchema);

/** How many wait for the reader. Ask it only of a holder of one of `decidableDepositKinds`. */
export async function countDepositApprovals(): Promise<number> {
  const { total } = await apiGet(`${API}/pending-count`, depositApprovalCountSchema);
  return total;
}
