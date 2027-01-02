import 'server-only';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { listGlAccounts } from '../chart/chart-service';
import type { LedgerDetailLine } from './opening-detail';
import { readAllOpeningLines } from './opening-service';

/** The control accounts whose detail is stated on a tab of the batch. */
export type DetailKind =
  | 'SHARE_CAPITAL'
  | 'MEMBER_DEPOSITS'
  | 'SAVINGS_DEPOSITS'
  | 'ACCRUED_INTEREST_PAYABLE'
  | 'LOAN_PRINCIPAL'
  | 'ACCRUED_INTEREST_RECEIVABLE';

/**
 * The batch's own lines on some control accounts, to compare with their detail; a kind the chart has
 * no account of is left out. `null` when none can be told: no access to the chart, or the batch
 * changed while it was read. The platform can't filter a batch's lines by account (SG-5), so all of
 * them are read: at most 2,000, as the line editor does.
 */
export async function readLedgerDetailLines(
  batchId: string,
  holder: PermissionHolder,
  kinds: readonly DetailKind[],
): Promise<ReadonlyMap<DetailKind, readonly LedgerDetailLine[]> | null> {
  if (!canTenantWide(holder, 'gl_account.view')) return null;
  const controls = await listGlAccounts({
    cursor: null,
    trail: [],
    size: 100,
    control: true,
    status: null,
    accountClass: null,
    balanceWatch: null,
    search: null,
    malformed: false,
  });
  const accountsOf = kinds.flatMap((kind) => {
    const ids = controls.items
      .filter((account) => account.controlSubledgerKind === kind)
      .map((account) => account.id);
    return ids.length === 0 ? [] : [[kind, new Set(ids)] as const];
  });
  if (accountsOf.length === 0) return new Map();
  const read = await readAllOpeningLines(batchId);
  if (!read.complete) return null;
  return new Map(
    accountsOf.map(([kind, ids]) => [kind, read.lines.filter((line) => ids.has(line.accountId))]),
  );
}
