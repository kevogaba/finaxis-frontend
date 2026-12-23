import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { OPENING_MIN_LINES, type OpeningBatch } from './opening-contract';

export type OpeningAction =
  | 'editLines'
  | 'importLines'
  | 'editDetails'
  | 'submit'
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
  cancel: 'opening_balance.prepare',
  cancelStranded: 'accounting_draft.cancel',
  approve: 'opening_balance.approve',
  reject: 'opening_balance.approve',
  reverse: 'opening_balance.reverse',
};

export interface ActionState {
  allowed: boolean;
  reason?: string;
}

export interface OpeningActionView extends ActionState {
  action: OpeningAction;
}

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

const ALLOWED: ActionState = { allowed: true };
const blocked = (reason: string): ActionState => ({ allowed: false, reason });

const NOT_THE_MAKER: Partial<Record<OpeningAction, string>> = {
  editLines: 'Only the person who created this draft can change its lines.',
  importLines: 'Only the person who created this draft can change its lines.',
  editDetails: 'Only the person who created this draft can change it.',
  submit: 'Only the person who created this draft can submit it.',
  cancel:
    'Only the person who created this draft can cancel it. If they no longer can, an administrator can cancel it for them.',
};

type JudgedBatch = Pick<
  OpeningBatch,
  'status' | 'createdBy' | 'submittedBy' | 'decidedBy' | 'lineCount' | 'totalDebit' | 'totalCredit'
>;

function submitState(batch: JudgedBatch): ActionState {
  if ((batch.lineCount ?? 0) < OPENING_MIN_LINES) {
    return blocked('Add at least two lines before you submit.');
  }
  if (
    batch.totalDebit !== null &&
    batch.totalCredit !== null &&
    compareAmounts(batch.totalDebit, batch.totalCredit) !== 0
  ) {
    return blocked('Debits and credits must be equal before you submit.');
  }
  return ALLOWED;
}

/** Whether `userId` may take `action` now, with the reason when they may not. */
export function openingActionState(
  batch: JudgedBatch,
  action: OpeningAction,
  userId: string,
): ActionState {
  switch (action) {
    case 'editLines':
    case 'importLines':
    case 'editDetails':
    case 'cancel':
    case 'submit': {
      if (batch.createdBy !== userId) return blocked(NOT_THE_MAKER[action] ?? '');
      return action === 'submit' ? submitState(batch) : ALLOWED;
    }
    case 'approve':
    case 'reject':
      return batch.createdBy === userId || batch.submittedBy === userId
        ? blocked('You prepared these opening balances, so someone else must decide.')
        : ALLOWED;
    case 'reverse':
      return batch.decidedBy === userId
        ? blocked('You approved these opening balances, so someone else must reverse them.')
        : ALLOWED;
    case 'cancelStranded':
      return ALLOWED;
  }
}

const BY_STATUS: Readonly<Record<string, readonly OpeningAction[]>> = {
  DRAFT: ['editLines', 'editDetails', 'submit'],
  PENDING_APPROVAL: ['approve', 'reject'],
  POSTED: ['reverse'],
};

/**
 * The one cancel a draft offers: its maker's own, or an administrator's for someone else's draft.
 * A maker who can no longer prepare is offered the administrator's when they hold it.
 */
function cancelAction(
  holder: PermissionHolder,
  batch: JudgedBatch,
  userId: string,
): 'cancel' | 'cancelStranded' {
  const own = batch.createdBy === userId && openingActionPermitted(holder, 'cancel');
  return !own && openingActionPermitted(holder, 'cancelStranded') ? 'cancelStranded' : 'cancel';
}

/**
 * The actions the record shows: those the status takes and the holder's role covers. One the holder
 * may not take on this batch (a two-person rule, or a draft that isn't ready) stays, with its reason.
 */
export function openingActions(
  holder: PermissionHolder,
  batch: JudgedBatch,
  userId: string,
): OpeningActionView[] {
  const offered: OpeningAction[] = [...(BY_STATUS[batch.status] ?? [])];
  if (batch.status === 'DRAFT') offered.push(cancelAction(holder, batch, userId));
  // Edit lines gives the same reason, so one of the two is enough for someone else's draft.
  if (batch.status === 'DRAFT' && batch.createdBy === userId) offered.splice(1, 0, 'importLines');
  return offered
    .filter((action) => openingActionPermitted(holder, action))
    .map((action) => ({ action, ...openingActionState(batch, action, userId) }));
}
