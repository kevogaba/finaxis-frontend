import { withViews } from '@/auth/permission-views';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { accountPath, changesAccount } from '../accounts/deposit-account-rules';
import { formatMoney, isTerm } from '../products/deposit-product-rules';
import { OWED_LABELS } from '../transfers/transfer-rules';
import { TRANSFER, WITHDRAW, withdrawalRefusals } from '../withdrawals/withdrawal-rules';
import type {
  Frequency,
  Instruction,
  InstructionKind,
  InstructionRun,
  InstructionStatus,
  InstructionTarget,
  RunStatus,
} from './instruction-contract';

export const instructionsPath = (accountId: string) =>
  `${accountPath('savings', accountId)}/instructions`;
export const newInstructionPath = (accountId: string) => `${instructionsPath(accountId)}/new`;
export const instructionPath = (accountId: string, instructionId: string) =>
  `${instructionsPath(accountId)}/${instructionId}`;

export const KIND_LABELS: Record<InstructionKind, string> = {
  FIXED_AMOUNT: 'The same amount each time',
  SWEEP_ABOVE: 'Everything above an amount',
};
export const TARGET_LABELS: Record<InstructionTarget, string> = {
  DEPOSIT_ACCOUNT: 'Another account of theirs',
  OBLIGATION: 'What they owe',
  PAYOUT: 'The member',
};
export const FREQUENCY_LABELS: Record<Frequency, string> = {
  WEEKLY: 'Every week',
  MONTHLY: 'Every month',
  QUARTERLY: 'Every 3 months',
  YEARLY: 'Every year',
};
export const INSTRUCTION_STATUS: Record<InstructionStatus, { label: string; tone: StatusTone }> = {
  ACTIVE: { label: 'Running', tone: 'success' },
  PAUSED: { label: 'Paused', tone: 'warning' },
  ENDED: { label: 'Ended', tone: 'default' },
};
export const RUN_STATUS: Record<RunStatus, { label: string; tone: StatusTone }> = {
  DONE: { label: 'Done', tone: 'success' },
  RETRYING: { label: 'Tried again tomorrow', tone: 'warning' },
  FAILED: { label: 'Not done', tone: 'error' },
  NOTHING_DUE: { label: 'Nothing to move', tone: 'default' },
};

/** Whether an account can have instructions: fixed and call deposits say at their end what happens. */
export const hasInstructions = ({
  savings,
  productType,
}: Pick<DepositAccount, 'savings' | 'productType'>): boolean =>
  savings !== null && !isTerm(productType);

/** Where this person can have the member's money sent from this account: nowhere without the permission
 * to keep accounts and to move it there. */
export function instructionTargets(
  holder: PermissionHolder,
  account: Pick<DepositAccount, 'savings' | 'productType' | 'status' | 'branchId'>,
): InstructionTarget[] {
  if (!hasInstructions(account) || !changesAccount(holder, 'savings', account)) return [];
  const may = (code: string) =>
    withViews([code]).every((each) => canActAtBranch(holder, each, account.branchId));
  return [
    ...(may(TRANSFER) ? (['DEPOSIT_ACCOUNT', 'OBLIGATION'] as const) : []),
    ...(may(WITHDRAW) ? (['PAYOUT'] as const) : []),
  ];
}

/** What it moves and where, such as "KES 5,000.00 to Member deposits, D-000001". `accounts` names the
 * member's accounts the reader may see. */
export function whatMoves(
  instruction: Pick<Instruction, 'kind' | 'amount' | 'target' | 'toAccountId' | 'owed'>,
  currencyCode: string,
  accounts: ReadonlyMap<string, string>,
): string {
  const { kind, target, toAccountId, owed } = instruction;
  const amount = formatMoney(instruction.amount, currencyCode);
  const moved = kind === 'SWEEP_ABOVE' ? `Everything above ${amount}` : amount;
  if (target === 'PAYOUT') return `${moved} to the member`;
  if (target === 'OBLIGATION') {
    return owed === null
      ? `${moved} to what they owe`
      : `${moved} to what they owe: ${OWED_LABELS[owed].toLowerCase()}`;
  }
  return `${moved} to ${accounts.get(toAccountId ?? '') ?? 'another account of theirs'}`;
}

const TOO_LITTLE = 'There wasn’t enough money in the account.';
const FAILURES: Readonly<Record<string, string>> = {
  'deposits.balance_insufficient': TOO_LITTLE,
  'deposits.destination_invalid': 'The money can’t go to that account any more.',
  'payments.split_obligation_exceeded': 'The member owed less than this.',
  'payments.receipt_part_declined': 'What the member owes couldn’t take the money.',
  'deposits.signatories_insufficient': 'The people who signed may no longer sign for the member.',
};

/** What became of a due date and why, for a row's second line. */
export function runNote({ status, failure, attempts }: InstructionRun): string | null {
  if (status === 'DONE' || status === 'NOTHING_DUE') return null;
  const why =
    failure === null ? 'It was stopped.' : (FAILURES[failure] ?? withdrawalRefusals([failure])[0]);
  return attempts > 1 ? `${why ?? ''} Tried ${String(attempts)} times.` : (why ?? null);
}

const day = (wire: string) => formatBusinessDate(wire, 'short');

/** The newest due date in one line, such as "Done, 5 Dec 2026". */
export const lastTime = (run: InstructionRun | null): string =>
  run === null ? 'Never' : `${RUN_STATUS[run.status].label}, ${day(run.dueOn)}`;

/** Everything about one, for its page. */
export function instructionItems(
  instruction: Instruction,
  currencyCode: string,
  accounts: ReadonlyMap<string, string>,
): { label: string; value: string }[] {
  const { endsOn, nextOn, retries, status } = instruction;
  return [
    { label: 'What', value: whatMoves(instruction, currencyCode, accounts) },
    { label: 'How often', value: FREQUENCY_LABELS[instruction.frequency] },
    { label: 'First time', value: day(instruction.startsOn) },
    { label: 'Last day', value: endsOn === null ? 'Until it is ended' : day(endsOn) },
    ...(status === 'ACTIVE' && nextOn !== null ? [{ label: 'Next time', value: day(nextOn) }] : []),
    { label: 'If it can’t be done', value: retriesText(retries) },
    { label: 'Asked for on', value: day(instruction.givenOn) },
  ];
}

export const retriesText = (retries: number): string =>
  retries === 0
    ? 'Not tried again'
    : `Tried again for ${String(retries)} more day${retries === 1 ? '' : 's'}`;

export type InstructionAct = 'pause' | 'resume' | 'end';
export const INSTRUCTION_ACTS: Record<
  InstructionAct,
  { label: string; title: string; text: string; done: string }
> = {
  pause: {
    label: 'Pause',
    title: 'Pause this instruction?',
    text: 'Nothing moves until it is started again. A day that waits to be tried again is given up.',
    done: 'Instruction paused',
  },
  resume: {
    label: 'Start again',
    title: 'Start this instruction again?',
    text: 'It goes on from its next day. The days it missed aren’t made up for.',
    done: 'Instruction started again',
  },
  end: {
    label: 'End it',
    title: 'End this instruction?',
    text: 'Nothing moves any more, and it can’t be started again. Make a new one if the member changes their mind.',
    done: 'Instruction ended',
  },
};
export const actsOn = (status: InstructionStatus): InstructionAct[] =>
  status === 'ENDED' ? [] : [status === 'ACTIVE' ? 'pause' : 'resume', 'end'];
