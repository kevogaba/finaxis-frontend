import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  CASH_TRANSFER_APPROVE,
  CASH_TRANSFER_REQUEST,
  POST_INTER_BRANCH,
  TILL_SESSION_OPERATE,
} from '../payments-permissions';
import type { MyTill, Till } from '../tills/till-contract';
import type { CashTransfer, TransferStatus } from './transfer-contract';

export const TRANSFERS_PATH = '/payments/cash-transfers';
export const transferPath = (id: string) => `${TRANSFERS_PATH}/${id}`;
export const SEND_CASH_PATH = `${TRANSFERS_PATH}/new`;

export const SCOPED_TRANSFERS_NOTE =
  'Only cash from or to tills of branches you can view is shown.';

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  PENDING: 'To decide',
  APPROVED: 'To be received',
  RECEIVED: 'Received',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  CANCELLED: 'Called off',
};
export const TRANSFER_TONES: Record<TransferStatus, StatusTone> = {
  PENDING: 'warning',
  APPROVED: 'info',
  RECEIVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  CANCELLED: 'default',
};

/** A till's name, for a transfer that carries only its id. */
export const tillLabel = (till: Till | undefined): string => till?.name ?? 'A till you can’t view';

export type TransferAct = 'approve' | 'reject' | 'withdraw' | 'cancel' | 'receive';

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The branch the session has selected, `null` for All branches. */
  selectedBranchId: string | null;
  /** The two tills, `undefined` where this person can't view one. */
  from: Till | undefined;
  to: Till | undefined;
  /** The name of the branch the cash arrives in. */
  toBranchName: string;
  /** Whether somebody other than who asked must approve. */
  secondPerson: SwitchState;
  mine: MyTill | null;
}

interface Acts {
  acts: TransferAct[];
  note?: string;
}

/** Whoever holds the till the cash goes to counts it in, never the person who sends it. It is posted
 * then, which the ledger takes only from the branch the cash arrives in. */
function receiving({ from, to, holder, selectedBranchId, toBranchName, mine }: Caller): Acts {
  if (!to || !canActAtBranch(holder, TILL_SESSION_OPERATE, to.branchId)) return { acts: [] };
  const held = mine?.held;
  // The sender has nothing to do but wait.
  if (held && held.till.id === from?.id) return { acts: [] };
  if (
    held?.till.id !== to.id ||
    held.session.status !== 'OPEN' ||
    held.session.businessDate !== mine?.businessDate
  ) {
    return {
      acts: [],
      note: `Whoever has ${to.name} open today counts this cash and receives it.`,
    };
  }
  if (from?.branchId !== to.branchId && !canActAtBranch(holder, POST_INTER_BRANCH, to.branchId)) {
    return {
      acts: [],
      note: 'This cash comes from another branch, and your role doesn’t let you receive that.',
    };
  }
  if (selectedBranchId !== to.branchId) {
    return {
      acts: [],
      note: `Select ${toBranchName} at the top of the page to receive this cash.`,
    };
  }
  return { acts: ['receive'], note: 'Count the cash before you receive it.' };
}

/** What this person can do to a transfer now, and why the next step isn't theirs. */
export function transferActs(
  transfer: Pick<CashTransfer, 'status' | 'requestedBy'>,
  caller: Caller,
): Acts {
  const { userId, holder, from, secondPerson } = caller;
  const decides =
    from !== undefined && canActAtBranch(holder, CASH_TRANSFER_APPROVE, from.branchId);
  const own = transfer.requestedBy === userId;
  if (transfer.status === 'PENDING') {
    const withdraws =
      own && from !== undefined && canActAtBranch(holder, CASH_TRANSFER_REQUEST, from.branchId);
    if (!own) return { acts: decides ? ['approve', 'reject'] : [] };
    const acts: TransferAct[] = withdraws ? ['withdraw'] : [];
    if (!decides || secondPerson === 'on') {
      return { acts, note: 'You asked for this, so someone else must approve it.' };
    }
    return {
      acts: ['approve', ...acts],
      note: 'You asked for this. If your institution lets you approve it yourself, it is recorded as a high-severity event.',
    };
  }
  if (transfer.status !== 'APPROVED') return { acts: [] };
  const { acts, note } = receiving(caller);
  return {
    acts: [...acts, ...(decides ? (['cancel'] as const) : [])],
    ...(note !== undefined && { note }),
  };
}
