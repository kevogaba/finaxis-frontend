import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { OPENING_MIN_LINES, type OpeningBatch } from './opening-contract';

export type OpeningAction =
  | 'editLines'
  | 'importLines'
  | 'editDetails'
  | 'submit'
  | 'withdraw'
  | 'cancel'
  | 'cancelStranded'
  | 'approve'
  | 'reject'
  | 'reverse';

/** The mutation code the platform checks for each action, always tenant-wide. */
const ACTION_CODE: Readonly<Record<OpeningAction, string>> = {
  editLines: 'opening_balance.prepare',
  importLines: 'opening_balance.prepare',
  editDetails: 'opening_balance.prepare',
  submit: 'opening_balance.prepare',
  withdraw: 'opening_balance.prepare',
  cancel: 'opening_balance.prepare',
  cancelStranded: 'accounting_draft.cancel',
  approve: 'opening_balance.approve',
  reject: 'opening_balance.approve',
  reverse: 'opening_balance.reverse',
};

/** Reading opening balances needs `opening_balance.view` tenant-wide. */
export function canReadOpeningBalances(holder: PermissionHolder): boolean {
  return canTenantWide(holder, 'opening_balance.view');
}

/** Whether the holder holds the action's code and its paired views tenant-wide. */
export function openingActionPermitted(holder: PermissionHolder, action: OpeningAction): boolean {
  return canAllTenantWide(holder, withViews([ACTION_CODE[action]]));
}

/** Creating and changing a batch needs the prepare code with its views. */
export function canPrepareOpeningBalances(holder: PermissionHolder): boolean {
  return openingActionPermitted(holder, 'editLines');
}

/** A rejected batch is a draft again: the platform keeps who rejected it, and why, until resubmitted. */
export function isRejectedDraft(batch: Pick<OpeningBatch, 'status' | 'decidedBy'>): boolean {
  return batch.status === 'DRAFT' && batch.decidedBy !== null;
}

/** Why another preparer can't open a draft's lines. */
export const NOT_THE_MAKER = 'Only the person who created this draft can change its lines.';

type JudgedBatch = Pick<
  OpeningBatch,
  'status' | 'createdBy' | 'submittedBy' | 'decidedBy' | 'lineCount' | 'totalDebit' | 'totalCredit'
>;

/** Why a draft isn't ready to submit, or `null` when it is. */
function submitNote(batch: JudgedBatch): string | null {
  if ((batch.lineCount ?? 0) < OPENING_MIN_LINES) {
    return 'Add at least two lines before you submit.';
  }
  if (
    batch.totalDebit !== null &&
    batch.totalCredit !== null &&
    compareAmounts(batch.totalDebit, batch.totalCredit) !== 0
  ) {
    return 'Debits and credits must be equal before you submit.';
  }
  return null;
}

/**
 * What the reader may do with the batch now, and the note when the next step waits on something
 * else. A draft is its maker's alone, except that an administrator may cancel it (`cancelStranded`);
 * the maker and the submitter never decide, the maker may take back what waits, and the approver
 * never reverses.
 */
export function openingNextSteps(
  holder: PermissionHolder,
  batch: JudgedBatch,
  userId: string,
): { actions: OpeningAction[]; note?: string } {
  const isMaker = batch.createdBy === userId;
  switch (batch.status) {
    case 'DRAFT': {
      const stranded: OpeningAction[] = openingActionPermitted(holder, 'cancelStranded')
        ? ['cancelStranded']
        : [];
      if (!canPrepareOpeningBalances(holder)) return { actions: stranded };
      if (!isMaker) {
        return {
          actions: stranded,
          note: 'Only the person who created this draft can change or submit it; if they no longer can, an administrator can cancel it.',
        };
      }
      const note = submitNote(batch);
      return note === null
        ? { actions: ['editLines', 'importLines', 'editDetails', 'submit', 'cancel'] }
        : { actions: ['editLines', 'importLines', 'editDetails', 'cancel'], note };
    }
    case 'PENDING_APPROVAL': {
      const decides = openingActionPermitted(holder, 'approve');
      if (isMaker && canPrepareOpeningBalances(holder)) {
        return {
          actions: ['withdraw'],
          note: 'You prepared these opening balances, so someone else must approve them. Withdraw them if something is wrong.',
        };
      }
      if (isMaker || (decides && batch.submittedBy === userId)) {
        return {
          actions: [],
          note: 'You prepared these opening balances, so someone else must approve them; if something is wrong, ask an approver to reject them.',
        };
      }
      return { actions: decides ? ['approve', 'reject'] : [] };
    }
    case 'POSTED':
      if (!openingActionPermitted(holder, 'reverse')) return { actions: [] };
      return batch.decidedBy === userId
        ? {
            actions: [],
            note: 'You approved these opening balances, so someone else must reverse them.',
          }
        : { actions: ['reverse'] };
    default:
      return { actions: [] };
  }
}
