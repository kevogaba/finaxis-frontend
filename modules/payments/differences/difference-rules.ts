import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { daysInclusive, fromWireDate } from '@/lib/accounting/wire-date';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import {
  RECONCILIATION_RESOLVE,
  viewsPaymentFiles,
  viewsPayouts,
  viewsReceipts,
} from '../payments-permissions';
import { LAST_DAY } from '../receipts/receive-form';
import type {
  Difference,
  DifferenceDetails,
  Problem,
  RecordKind,
  Resolution,
} from './difference-contract';

export const DIFFERENCES_PATH = '/payments/differences';
export const differencePath = (differenceId: string) => `${DIFFERENCES_PATH}/${differenceId}`;

export const PROBLEM_LABELS: Record<Problem, string> = {
  UNEXPLAINED_IN: 'Money came in and nothing explains it',
  UNEXPLAINED_OUT: 'Money went out and nothing explains it',
  AMOUNT_DIFFERS: 'The amounts differ',
  NOT_ON_STATEMENT: 'We recorded it, the statement doesn’t show it',
  TRANSFER_OVERDUE: 'Money between accounts has not arrived',
  BALANCE_DIFFERS: 'The balances differ',
};

/** What each problem means, and what usually settles it. */
export const PROBLEM_HELP: Record<Problem, string> = {
  UNEXPLAINED_IN:
    'The statement shows money coming in that isn’t a new payment, such as a payout that was sent back.',
  UNEXPLAINED_OUT:
    'The statement shows money leaving that no payout or payment file explains, such as a bank charge.',
  AMOUNT_DIFFERS: 'The statement names something we recorded, with another amount.',
  NOT_ON_STATEMENT:
    'If a later statement shows it, this settles itself. Settle it yourself only when it never will.',
  TRANSFER_OVERDUE:
    'It settles itself once the money arrives or the movement is called off. Nobody can settle it here.',
  BALANCE_DIFFERS:
    'The balance at the end of the statement isn’t what the accounts say, after every other difference is counted. It settles itself once they agree.',
};

export const RESOLUTION_LABELS: Record<Resolution, string> = {
  MATCHED: 'It is something we recorded',
  JOURNAL_POSTED: 'A journal records it',
  REVERSED: 'What we recorded was undone',
  PROVIDER_CORRECTED: 'The bank put it right',
  ACCEPTED: 'Accepted as it is',
};

/** What we recorded, where its number can't be read. */
export const RECORD_LABELS: Record<RecordKind, string> = {
  RECEIPT: 'Receipt',
  PAYOUT: 'Payout',
  TRANSFER: 'Movement',
  PAYOUT_BATCH: 'Payment file',
};

export const settlesDifferences = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([RECONCILIATION_RESOLVE]));

/** Days since its last day; 0 while there is time, when no day was set, once it is settled, or where
 * today isn't known. */
export function daysLate(
  { open, settleBy }: Pick<Difference, 'open' | 'settleBy'>,
  today: string,
): number {
  if (!open || settleBy === null || today === LAST_DAY) return 0;
  const last = fromWireDate(settleBy);
  return last < today ? daysInclusive(last, today) - 1 : 0;
}

export const lateness = (days: number): string => (days === 1 ? '1 day late' : `${days} days late`);

/** How a person can say it is settled. The first three name what the line of the statement is. */
export const ANSWERS = [
  'RECEIPT',
  'PAYOUT',
  'FILE',
  'JOURNAL',
  'UNDONE',
  'CORRECTED',
  'ACCEPTED',
] as const;
export type Answer = (typeof ANSWERS)[number];

/** The answers the platform takes for this difference (`ReconciliationResolution.settles`), less those
 * whose record the reader can't look up. */
export function answersFor(
  { difference: { problem, record }, line }: DifferenceDetails,
  holder: PermissionHolder,
  hasFiles: boolean,
): Answer[] {
  if (problem === 'TRANSFER_OVERDUE') return [];
  if (problem === 'BALANCE_DIFFERS') return ['ACCEPTED'];
  if (problem === 'NOT_ON_STATEMENT') return ['UNDONE', 'ACCEPTED'];
  const out = line?.direction === 'OUT';
  return ANSWERS.filter((answer) => {
    switch (answer) {
      case 'RECEIPT':
        return viewsReceipts(holder);
      case 'PAYOUT':
        return viewsPayouts(holder);
      case 'FILE':
        return out && hasFiles && viewsPaymentFiles(holder);
      case 'JOURNAL':
        return canReadPostedJournals(holder);
      case 'UNDONE':
        // Matching the line anew after an undoing is for receipts only.
        return problem === 'AMOUNT_DIFFERS' && record?.kind === 'RECEIPT';
      default:
        return true;
    }
  });
}

export function answerLabel(answer: Answer, direction: 'IN' | 'OUT' | undefined): string {
  switch (answer) {
    case 'RECEIPT':
      return direction === 'OUT' ? 'A receipt whose money was sent back' : 'A receipt we recorded';
    case 'PAYOUT':
      return direction === 'IN' ? 'A payout that came back' : 'A payout we made';
    case 'FILE':
      return 'A payment file, taken as one amount';
    case 'JOURNAL':
      return 'Something accounting has now posted';
    case 'UNDONE':
      return 'What we recorded was undone';
    case 'CORRECTED':
      return 'The bank put it right';
    case 'ACCEPTED':
      return 'Accept it as it is';
  }
}

/** What an answer needs or does, under the choice. */
export const ANSWER_HELP: Record<Answer, string> = {
  RECEIPT: 'Its amount must be the statement’s, and no other line may show it.',
  PAYOUT: 'Its amount must be the statement’s, and no other line may show it.',
  FILE: 'Only files of the same amount from this account are offered.',
  JOURNAL: 'For example bank charges. The journal must record exactly what is missing.',
  UNDONE: 'Undo it first, on its own page. Money that did come in is then recorded anew.',
  CORRECTED: 'Another line of a statement takes it back. Nothing changes in the accounts.',
  ACCEPTED: 'Nothing changes in the accounts. Say in the note why that is right.',
};
