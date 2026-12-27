import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { accountingPendingCountSchema, pendingApprovalPageSchema } from './approvals-contract';
import { approvalsApiPath, type ApprovalsQuery } from './approvals-query';

/** What waits for the caller's decision, the oldest first. Their own requests are left out. */
export const listPendingApprovals = (query: ApprovalsQuery) =>
  apiGet(approvalsApiPath(query), pendingApprovalPageSchema);

/** How many the list holds. Ask it only of a holder of one of `approvableKinds`: one who can approve
 * nothing is refused (403). */
export async function countAccountingApprovals(): Promise<number> {
  const { total } = await apiGet(
    '/api/v1/accounting/approvals/pending-count',
    accountingPendingCountSchema,
  );
  return total;
}
