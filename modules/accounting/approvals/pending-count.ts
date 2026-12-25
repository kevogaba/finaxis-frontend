import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { accountingPendingCountSchema } from './approvals-contract';

/**
 * The types the Approvals page lists. The platform counts three more (posting rule versions, account
 * mapping sets and balance watch thresholds), which are approved on their own records: a count that
 * included them could lead to an empty page.
 */
const LISTED_TYPES = [
  'GL_ACCOUNT',
  'MANUAL_JOURNAL',
  'FISCAL_PERIOD_CLOSE',
  'EXCHANGE_RATE',
  'EXCHANGE_RATE_TOLERANCE',
  'OPENING_BALANCE',
  'CHART_TEMPLATE_ADOPTION',
  'SURPLUS_APPROPRIATION',
] as const;

/** How many approvals on the Approvals page wait for the caller, whose own requests are left out. Ask
 * it only of a holder of `hasAccountingApprovals`: one who can approve nothing is refused (403). */
export async function countAccountingApprovals(): Promise<number> {
  const { byType } = await apiGet(
    '/api/v1/accounting/approvals/pending-count',
    accountingPendingCountSchema,
  );
  return LISTED_TYPES.reduce((total, type) => total + (byType[type] ?? 0), 0);
}
