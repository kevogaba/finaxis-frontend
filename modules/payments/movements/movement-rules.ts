import { actionableBranchIds, canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { daysInclusive, fromWireDate } from '@/lib/accounting/wire-date';
import { canReverseJournals } from '@/modules/accounting/posted-journals/posted-rules';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  CASH_TRANSFER_APPROVE,
  CASH_TRANSFER_REQUEST,
  POST_INTER_BRANCH,
  viewsSettlementAccounts,
  viewsTills,
} from '../payments-permissions';
import { proposalActs } from '../proposal-acts';
import { LAST_DAY } from '../receipts/receive-form';
import type { MyTill } from '../tills/till-contract';
import type { Movement, MovementEnd, MovementStatus } from './movement-contract';

export const MOVEMENTS_PATH = '/payments/bank-movements';
export const movementPath = (movementId: string) => `${MOVEMENTS_PATH}/${movementId}`;
export const NEW_MOVEMENT_PATH = `${MOVEMENTS_PATH}/new`;

export const SCOPED_MOVEMENTS_NOTE =
  'Only money that leaves or arrives at branches you can view is shown.';

export const MOVEMENT_LABELS: Record<MovementStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'To be sent',
  SENT: 'On its way',
  RECEIVED: 'Arrived',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  CANCELLED: 'Called off',
};
export const MOVEMENT_TONES: Record<MovementStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'info',
  SENT: 'info',
  RECEIVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  CANCELLED: 'default',
};

/** Whether this person asks to move money from some branch. They choose among the accounts, so they must
 * see them. */
export const asksMovements = (holder: PermissionHolder): boolean =>
  viewsTills(holder) &&
  viewsSettlementAccounts(holder) &&
  (canActAtBranch(holder, CASH_TRANSFER_REQUEST, null) ||
    actionableBranchIds(holder, CASH_TRANSFER_REQUEST, []).length > 0);

/** Days since money on its way should have arrived; 0 when it isn't late, or today isn't known. */
export function daysOverdue(
  { status, expectedOn }: Pick<Movement, 'status' | 'expectedOn'>,
  today: string,
): number {
  if (status !== 'SENT' || today === LAST_DAY) return 0;
  const expected = fromWireDate(expectedOn);
  return expected < today ? daysInclusive(expected, today) - 1 : 0;
}

/** An end as the reader knows it. */
export interface Place extends MovementEnd {
  name: string;
  /** `null` where the reader can't view the vault or the account. */
  branchId: string | null;
}

export type MovementAct = 'approve' | 'reject' | 'withdraw' | 'send' | 'receive' | 'cancel';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The branch the session has selected, `null` for All branches. */
  selectedBranchId: string | null;
  from: Place;
  to: Place;
  branchName: (branchId: string) => string;
  /** Whether somebody other than who asked must approve. */
  secondPerson: SwitchState;
  mine: MyTill | null;
  /** Whether a statement of the account it goes to shows the amount; `null` where the reader can't
   * read statements, `unread` when reading them failed. */
  shown: boolean | 'unread' | null;
}

interface Acts {
  acts: MovementAct[];
  note?: string;
}

const holdsVault = ({ id }: MovementEnd, mine: MyTill | null): boolean =>
  mine?.held?.till.id === id &&
  mine.held.session.status === 'OPEN' &&
  mine.held.session.businessDate === mine.businessDate;

/** Whether the ledger would take what this act books at `place`, and what to do where it wouldn't. */
function booksAt(place: Place, verb: string, caller: Caller): Acts | null {
  if (place.kind === 'VAULT' && !holdsVault(place, caller.mine)) {
    return { acts: [], note: `Whoever has ${place.name} open today counts the cash and ${verb}.` };
  }
  if (place.branchId !== null && caller.selectedBranchId !== place.branchId) {
    const branch = caller.branchName(place.branchId);
    return { acts: [], note: `Select ${branch} at the top of the page. Then you can go on.` };
  }
  return null;
}

function sending(caller: Caller): Acts {
  const { from, holder } = caller;
  if (from.branchId === null || !canActAtBranch(holder, CASH_TRANSFER_REQUEST, from.branchId)) {
    return { acts: [] };
  }
  return (
    booksAt(from, 'sends it', caller) ?? {
      acts: ['send'],
      note:
        from.kind === 'VAULT'
          ? 'Send it once the cash has left the vault.'
          : 'Tell the bank to pay it first. Send it here once it has left the account.',
    }
  );
}

function receiving(caller: Caller): Acts {
  const { from, to, holder, shown } = caller;
  if (to.branchId === null || !canActAtBranch(holder, CASH_TRANSFER_REQUEST, to.branchId)) {
    return { acts: [] };
  }
  if (from.branchId !== to.branchId && !canActAtBranch(holder, POST_INTER_BRANCH, to.branchId)) {
    return {
      acts: [],
      note: 'This money comes from another branch, and your role doesn’t let you confirm that.',
    };
  }
  if (to.kind === 'ACCOUNT' && shown !== true) {
    return {
      acts: [],
      note:
        shown === 'unread'
          ? `The statements of ${to.name} couldn’t be read just now. Reload the page to confirm that it arrived.`
          : shown === null
            ? `Somebody who can read the statements of ${to.name} confirms that it arrived.`
            : `No statement of ${to.name} shows this amount yet. Import the statement, then confirm it here.`,
    };
  }
  return (
    booksAt(to, 'confirms it', caller) ?? {
      acts: ['receive'],
      note:
        to.kind === 'VAULT'
          ? 'Count the cash before you confirm it.'
          : `A statement of ${to.name} shows this amount. Confirm that it is this money.`,
    }
  );
}

/** Whether this person calls it off. What was sent is undone in the ledger, at the branch it left. */
const callsOff = ({ status }: Pick<Movement, 'status'>, caller: Caller): boolean => {
  const { from, holder, selectedBranchId } = caller;
  if (from.branchId === null || !canActAtBranch(holder, CASH_TRANSFER_APPROVE, from.branchId)) {
    return false;
  }
  return (
    status === 'APPROVED' || (canReverseJournals(holder) && selectedBranchId === from.branchId)
  );
};

/** What this person can do to a movement now, and why the next step isn't theirs. */
export function movementActs(
  movement: Pick<Movement, 'status' | 'requestedBy'>,
  caller: Caller,
): Acts {
  const { userId, holder, from, secondPerson } = caller;
  const at = (code: string) =>
    from.branchId !== null && canActAtBranch(holder, code, from.branchId);
  if (movement.status === 'PENDING') {
    return proposalActs({
      proposedBy: movement.requestedBy,
      callerId: userId,
      decides: at(CASH_TRANSFER_APPROVE),
      proposes: at(CASH_TRANSFER_REQUEST),
      secondPerson,
      subject: 'this',
    });
  }
  if (movement.status !== 'APPROVED' && movement.status !== 'SENT') return { acts: [] };
  const { acts, note } = movement.status === 'APPROVED' ? sending(caller) : receiving(caller);
  return {
    acts: [...acts, ...(callsOff(movement, caller) ? (['cancel'] as const) : [])],
    ...(note !== undefined && { note }),
  };
}
