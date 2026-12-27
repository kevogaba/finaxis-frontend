import { actionableBranchIds, canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import {
  absoluteAmount,
  compareAmounts,
  formatAmount,
  trimToMinorUnit,
} from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { TILL_MANAGE, TILL_SESSION_SUPERVISE } from '../payments-permissions';
import type { Till, TillKind, TillSession, TillStatus } from './till-contract';

export const TILLS_PATH = '/payments/tills';
export const tillPath = (tillId: string) => `${TILLS_PATH}/${tillId}`;
export const dayPath = (tillId: string, sessionId: string) =>
  `${tillPath(tillId)}/days/${sessionId}`;

export const KIND_LABELS: Record<TillKind, string> = { TILL: 'Till', VAULT: 'Vault' };
export const TILL_STATUS_LABELS: Record<TillStatus, string> = {
  ACTIVE: 'In use',
  CLOSED: 'Closed',
};

export const SCOPED_TILLS_NOTE = 'Only tills of branches you can view are shown.';

/** An amount beside its currency, as in "KES 1,240.00". */
export const formatCash = (amount: string, currencyCode: string): string =>
  formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');

/** Counted less expected, in words; `null` until the till is counted. */
export function differenceText(difference: string | null, currencyCode: string): string | null {
  if (difference === null) return null;
  const side = compareAmounts(difference, '0');
  if (side === 0) return 'None';
  const amount = formatCash(absoluteAmount(difference), currencyCode);
  return side < 0 ? `Short by ${amount}` : `Over by ${amount}`;
}

/** Whether somebody holds the till with this session: it isn't closed. */
export const isLive = (session: TillSession | null): session is TillSession =>
  session !== null && session.status !== 'CLOSED';

export interface TillState {
  label: string;
  tone: StatusTone;
}

/** What a till is doing now. `session` is its newest, `undefined` where that couldn't be read. */
export function tillState(
  till: Pick<Till, 'status' | 'overLimit'>,
  session: TillSession | null | undefined,
): TillState {
  if (till.status === 'CLOSED') return { label: 'Closed for good', tone: 'default' };
  if (session === undefined) return { label: 'Not known', tone: 'default' };
  if (!isLive(session)) return { label: 'Not open', tone: 'default' };
  if (session.differenceStatus === 'PENDING') {
    return { label: 'Difference to decide', tone: 'warning' };
  }
  if (till.overLimit) return { label: 'Must send cash', tone: 'warning' };
  return session.status === 'BALANCING'
    ? { label: 'Counted', tone: 'info' }
    : { label: 'Open', tone: 'success' };
}

/** What a day at a till came to, in the list of its days. */
export function dayState(session: TillSession): TillState {
  if (session.status === 'CLOSED') return { label: 'Closed', tone: 'default' };
  return tillState({ status: 'ACTIVE', overLimit: false }, session);
}

/** Whether this person adds tills at some branch. */
export const managesTills = (holder: PermissionHolder): boolean =>
  canActAtBranch(holder, TILL_MANAGE, null) ||
  actionableBranchIds(holder, TILL_MANAGE, []).length > 0;
export const managesTillsAt = (holder: PermissionHolder, branchId: string): boolean =>
  canActAtBranch(holder, TILL_MANAGE, branchId);

export type TillAct = 'approve' | 'reopen' | 'edit' | 'close';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The branch the session has selected, `null` for All branches. */
  selectedBranchId: string | null;
  branchName: string;
  /** Whether the difference of a till needs somebody other than who holds it. */
  secondPerson: SwitchState;
  /** The open business date, `null` when the day isn't open, `undefined` where it can't be read. */
  openDate: string | null | undefined;
}

/**
 * What this person can do to a till now, and why they can't approve its difference. Approving posts
 * to the ledger, which takes it only from the till's own branch. A day is opened again on its own
 * date only, never by the person who held the till.
 */
export function tillActs(
  till: Pick<Till, 'status' | 'branchId' | 'cashBalance'>,
  session: TillSession | null | undefined,
  { userId, holder, selectedBranchId, branchName, secondPerson, openDate }: Caller,
): { acts: TillAct[]; note?: string } {
  if (till.status === 'CLOSED') return { acts: [] };
  const acts: TillAct[] = [];
  let note: string | undefined;
  const supervises = canActAtBranch(holder, TILL_SESSION_SUPERVISE, till.branchId);
  if (supervises && session) {
    const own = session.tellerId === userId;
    if (session.differenceStatus === 'PENDING') {
      if (own && secondPerson === 'on') {
        note = 'You hold this till, so someone else must decide the difference.';
      } else if (selectedBranchId !== till.branchId) {
        note = `Select ${branchName} at the top of the page to decide this difference.`;
      } else {
        acts.push('approve');
        note = own
          ? 'You hold this till. If your institution lets you approve your own difference, it is recorded as a high-severity event.'
          : 'If the count looks wrong, ask the person who holds the till to count again.';
      }
    } else if (
      session.status === 'CLOSED' &&
      !own &&
      (openDate === undefined || openDate === session.businessDate)
    ) {
      acts.push('reopen');
    }
  }
  if (managesTillsAt(holder, till.branchId)) {
    acts.push('edit');
    if (session !== undefined && !isLive(session) && compareAmounts(till.cashBalance, '0') === 0) {
      acts.push('close');
    }
  }
  return { acts, ...(note !== undefined && { note }) };
}
