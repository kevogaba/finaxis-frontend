import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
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
}

const PRIOR_PERIOD_CODE = 'journal.post_prior_period';

const TERMINAL_REASON: Record<string, string> = {
  POSTED: "A posted journal can't change. A correction is a reversal of the posted journal.",
  CANCELLED: 'This journal is cancelled.',
};

const PENDING_CANCEL_REASON =
  'A journal waiting for approval is rejected back to draft before it can be cancelled.';

/** The status an action needs and the sentence shown when it is not there (R17). */
const STATUS_GATE: Record<JournalAction, { statuses: readonly string[]; reason: string }> = {
  edit: {
    statuses: ['DRAFT'],
    reason:
      'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.',
  },
  submit: { statuses: ['DRAFT'], reason: 'Only a draft can be submitted.' },
  approve: {
    statuses: ['PENDING_APPROVAL'],
    reason: 'Only a journal waiting for approval can be approved.',
  },
  reject: {
    statuses: ['PENDING_APPROVAL'],
    reason: 'Only a journal waiting for approval can be rejected.',
  },
  cancel: { statuses: ['DRAFT'], reason: 'Only a draft can be cancelled.' },
  cancelStranded: { statuses: ['DRAFT'], reason: 'Only a draft can be cancelled.' },
};

/** Reading the manual journals needs `journal.view` tenant-wide (R1). */
export function canReadManualJournals(holder: PermissionHolder): boolean {
  return canTenantWide(holder, 'journal.view');
}

/** Whether the holder holds the action's code and its views tenant-wide, whatever the status. */
export function journalActionPermitted(holder: PermissionHolder, action: JournalAction): boolean {
  return canAllTenantWide(holder, withViews([JOURNAL_ACTION_CODE[action]]));
}

/**
 * Whether the holder may run `action` on `journal` in `context`: the terminal and status gates
 * first (R17), then the action's code and views tenant-wide, then submit's rate check (R16), approve's
 * branch (R4) and dates (R15). A maker's or approver's own refusals stay with the server (R5).
 */
export function journalActionState(
  holder: PermissionHolder,
  journal: Pick<ManualJournal, 'status' | 'branchId' | 'postingDate' | 'lines'>,
  action: JournalAction,
  context: JournalContext,
): { allowed: boolean; reason?: string } {
  const terminal = TERMINAL_REASON[journal.status];
  if (terminal !== undefined) return { allowed: false, reason: terminal };

  const gate = STATUS_GATE[action];
  if (!gate.statuses.includes(journal.status)) {
    const pendingCancel =
      journal.status === 'PENDING_APPROVAL' && (action === 'cancel' || action === 'cancelStranded');
    return { allowed: false, reason: pendingCancel ? PENDING_CANCEL_REASON : gate.reason };
  }

  if (!journalActionPermitted(holder, action)) {
    return { allowed: false, reason: "Your role doesn't allow this." };
  }

  if (action === 'submit' && journal.lines.some((line) => line.functionalPerUnitRate === null)) {
    return {
      allowed: false,
      reason:
        'Every foreign-currency line needs its exchange rate before the journal can be submitted.',
    };
  }

  if (action === 'approve') {
    if (journal.branchId !== null && journal.branchId !== context.selectedBranchId) {
      const name = context.branchName ?? 'a branch';
      return {
        allowed: false,
        reason: `This journal belongs to ${name}. Select ${name} to approve it.`,
      };
    }

    if (journal.postingDate !== null && context.businessDate !== null) {
      // ISO yyyy-MM-dd strings order the same as the dates they stand for.
      const posting = fromWireDate(journal.postingDate);
      const business = fromWireDate(context.businessDate);
      if (posting > business) {
        return { allowed: false, reason: "This journal is dated after today's business date." };
      }
      if (posting < business && !canAllTenantWide(holder, withViews([PRIOR_PERIOD_CODE]))) {
        return {
          allowed: false,
          reason:
            "This journal is dated before today's business date; approving it needs the prior-period permission.",
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * The one cancel the record offers the holder (S4-5). Cancel is the maker's own, so a holder who may
 * create manual journals gets it; only a holder who may not gets Cancel stranded (the break-glass for
 * someone else's draft). The wire carries no maker, so the holder's codes decide which applies.
 */
export function journalCancelAction(holder: PermissionHolder): 'cancel' | 'cancelStranded' | null {
  if (journalActionPermitted(holder, 'cancel')) return 'cancel';
  if (journalActionPermitted(holder, 'cancelStranded')) return 'cancelStranded';
  return null;
}

/**
 * Whether the holder may write journals (create, edit): the create code tenant-wide (R7) and read
 * access to the chart of accounts tenant-wide, which the wizard needs for each line's account.
 */
export function canWriteJournals(holder: PermissionHolder): {
  visible: boolean;
  allowed: boolean;
  reason?: string;
} {
  const visible = journalActionPermitted(holder, 'edit');
  if (!visible) return { visible: false, allowed: false };
  if (!canTenantWide(holder, 'gl_account.view')) {
    return {
      visible: true,
      allowed: false,
      reason: 'Writing journal lines needs read access to the chart of accounts.',
    };
  }
  return { visible: true, allowed: true };
}
