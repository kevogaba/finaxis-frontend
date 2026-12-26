import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { isActor } from '@/modules/accounting/people';
import type { ManualJournal } from './journal-contract';

export type JournalAction = 'edit' | 'submit' | 'approve' | 'reject' | 'cancel' | 'cancelStranded';

/** The mutation code the platform checks for each action (plan, Assumption 1). */
export const JOURNAL_ACTION_CODE: Record<JournalAction, string> = {
  edit: 'journal.create_manual',
  cancel: 'journal.create_manual',
  submit: 'journal.submit',
  approve: 'journal.approve',
  reject: 'journal.approve',
  cancelStranded: 'accounting_draft.cancel',
};

/** The actions that carry a reason on the wire and in the dialog. */
export const REASON_REQUIRED: readonly JournalAction[] = ['reject', 'cancelStranded'];
export const REASON_OPTIONAL: readonly JournalAction[] = ['cancel'];

/** The context an action is judged against: the selected branch, its name and the business date. */
export interface JournalContext {
  /** The selected branch's id, or `null` at All branches. */
  selectedBranchId: string | null;
  /**
   * The name of the journal's branch, when the caller resolved it (R4's sentence). `null` reads
   * as "a branch" in that sentence.
   */
  branchName: string | null;
  /** The business date as a wire `dd-MM-yyyy` string, or `null` when it could not be read. */
  businessDate: string | null;
  /** Who is asking: the platform's rules on who may act turn on it. */
  callerId: string;
}

const PRIOR_PERIOD_CODE = 'journal.post_prior_period';

const RATE_NOTE =
  'Every foreign-currency line needs its exchange rate before the journal can be submitted.';

/** Said to a holder who may approve journals, about one they made or submitted. */
const SELF_APPROVAL =
  'You created or submitted this journal, so a different person must approve it.';

/** Said on the edit page to someone other than the draft's maker. */
export const NOT_THE_MAKER = 'Only the person who created this draft can edit it.';

/** Said on the edit page to a holder who may write journals but can't read the chart. */
export const WRITE_NEEDS_CHART =
  'Writing journal lines needs read access to the chart of accounts.';

/** Why the journal can't be edited in its status (R17), or `null` for a draft. */
export function notEditableReason(status: string): string | null {
  switch (status) {
    case 'DRAFT':
      return null;
    case 'POSTED':
      return "A posted journal can't change. A correction is a reversal of the posted journal.";
    case 'CANCELLED':
      return 'This journal is cancelled.';
    default:
      return 'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.';
  }
}

/** Reading the manual journals needs `journal.view` tenant-wide (R1). */
export function canReadManualJournals(holder: PermissionHolder): boolean {
  return canTenantWide(holder, 'journal.view');
}

/** Whether the holder holds the action's code and its views tenant-wide, whatever the status. */
export function journalActionPermitted(holder: PermissionHolder, action: JournalAction): boolean {
  return canAllTenantWide(holder, withViews([JOURNAL_ACTION_CODE[action]]));
}

/** Whether approving `journal` is open in `context`: who asks, its branch (R4), then its date (R15). */
function approval(
  holder: PermissionHolder,
  journal: Pick<ManualJournal, 'branchId' | 'postingDate' | 'createdBy' | 'submittedBy'>,
  context: JournalContext,
): { open: boolean; note?: string } {
  if (isActor(context.callerId, journal.createdBy, journal.submittedBy)) {
    return { open: false, note: SELF_APPROVAL };
  }
  if (journal.branchId !== null && journal.branchId !== context.selectedBranchId) {
    const name = context.branchName ?? 'a branch';
    return { open: false, note: `This journal belongs to ${name}. Select ${name} to approve it.` };
  }
  if (journal.postingDate === null || context.businessDate === null) return { open: true };

  // ISO yyyy-MM-dd strings order the same as the dates they stand for.
  const posting = fromWireDate(journal.postingDate);
  const business = fromWireDate(context.businessDate);
  if (posting > business) {
    return {
      open: false,
      note: "This journal is dated after today's business date, so it can't be approved yet.",
    };
  }
  return {
    open: posting === business || canAllTenantWide(holder, withViews([PRIOR_PERIOD_CODE])),
  };
}

/**
 * What the holder may do with `journal` in `context` now, and the note for a holder whose next
 * step waits on something else. The status decides first (R17), then each action's code and views
 * tenant-wide, then who asks (a draft is its maker's own, and a maker or submitter never approves),
 * submit's rate check (R16) and approve's branch and dates (R4, R15).
 */
export function journalNextSteps(
  holder: PermissionHolder,
  journal: Pick<
    ManualJournal,
    'status' | 'branchId' | 'postingDate' | 'lines' | 'createdBy' | 'submittedBy'
  >,
  context: JournalContext,
): { actions: JournalAction[]; note?: string } {
  if (journal.status === 'DRAFT') {
    const own = isActor(context.callerId, journal.createdBy);
    const actions: JournalAction[] = own && canWriteJournals(holder) ? ['edit'] : [];
    const maySubmit = own && journalActionPermitted(holder, 'submit');
    const rated = journal.lines.every((line) => line.functionalPerUnitRate !== null);
    if (maySubmit && rated) actions.push('submit');
    const cancel = journalCancelAction(holder, own);
    if (cancel !== null) actions.push(cancel);
    return { actions, ...(maySubmit && !rated ? { note: RATE_NOTE } : {}) };
  }

  if (journal.status === 'PENDING_APPROVAL' && journalActionPermitted(holder, 'approve')) {
    const { open, note } = approval(holder, journal, context);
    return {
      actions: open ? ['approve', 'reject'] : ['reject'],
      ...(note === undefined ? {} : { note }),
    };
  }

  return { actions: [] };
}

/**
 * The one cancel the record offers the holder (S4-5): the maker cancels their `own` draft, and a
 * holder of the break-glass cancels someone else's (Cancel stranded).
 */
export function journalCancelAction(
  holder: PermissionHolder,
  own: boolean,
): 'cancel' | 'cancelStranded' | null {
  if (own && journalActionPermitted(holder, 'cancel')) return 'cancel';
  if (journalActionPermitted(holder, 'cancelStranded')) return 'cancelStranded';
  return null;
}

/**
 * Whether the holder may write journals (create, edit): the create code tenant-wide (R7) and read
 * access to the chart of accounts tenant-wide, which the wizard needs for each line's account.
 */
export function canWriteJournals(holder: PermissionHolder): boolean {
  return journalActionPermitted(holder, 'edit') && canTenantWide(holder, 'gl_account.view');
}
