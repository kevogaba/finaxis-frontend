import { isPositiveAmount, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { RuleChange, RuleItem } from '@/lib/rule-changes';
import { applicationPath, NEW_APPLICATION_PATH } from '../applications/application-rules';
import { LOAN_KINDS, type Loan, type LoanKind } from '../loans/loan-contract';
import { isLate, loanPath, overdueOf, roundedMoney } from '../loans/loan-rules';
import type { LoanOffer } from '../products/loan-product-contract';
import { formatMoney, percent } from '../products/loan-product-rules';
import { eachTime } from '../products/loan-quote-rules';

/** An application that changes a running loan. */
export type ChangeKind = Exclude<LoanKind, 'NEW'>;

export const changeKindOf = (value: string | null): ChangeKind | null =>
  LOAN_KINDS.find((kind): kind is ChangeKind => kind !== 'NEW' && kind === value) ?? null;

export const changeLoanPath = (loanId: string) => `${loanPath(loanId)}/change`;
export const changeFormPath = (loanId: string, kind: ChangeKind) =>
  `${NEW_APPLICATION_PATH}?loan=${loanId}&kind=${kind}`;
export const startPath = (applicationId: string) => `${applicationPath(applicationId)}/start`;

const PAYS_OFF: readonly ChangeKind[] = ['TOP_UP', 'REFINANCE'];
const CHOICES: Record<ChangeKind, { label: string; help: string }> = {
  TOP_UP: {
    label: 'More money',
    help: 'A top-up. A new, larger loan of the same kind pays this one off and the member gets the rest.',
  },
  REFINANCE: {
    label: 'Another kind of loan',
    help: 'A loan of another product pays this one off, and the member gets what is left of it.',
  },
  RESCHEDULE: {
    label: 'Other payment dates',
    help: 'The same loan at the same interest, paid in another number of payments.',
  },
  RESTRUCTURE: {
    label: 'Smaller payments, because they are struggling',
    help: 'The same loan at the same interest, in more payments. What is overdue becomes part of the loan, and it is reported as a restructured loan.',
  },
};
/** What a member can ask for. The law lets nobody who is late have another loan, so a late loan is never
 * paid off with one. */
export const changeChoices = (loan: Pick<Loan, 'status' | 'daysLate'>) =>
  (Object.keys(CHOICES) as ChangeKind[])
    .filter((kind) => !isLate(loan) || !PAYS_OFF.includes(kind))
    .map((value) => ({ value, ...CHOICES[value] }));

/** What of a loan a change has to cover today. */
export const toCover = (kind: ChangeKind, loan: Loan): string =>
  kind === 'RESCHEDULE'
    ? loan.owed.principal
    : kind === 'RESTRUCTURE'
      ? sumAmounts([loan.owed.principal, joinsTheLoan(loan)])
      : loan.owed.total;
/** What is overdue beside the loan itself, which becomes part of it when it is restructured. */
const joinsTheLoan = (loan: Loan): string => subtractAmounts(overdueOf(loan), loan.principalDue);

/** What the application form says of the loan it changes. */
export function changeNote(kind: ChangeKind, loan: Loan): string {
  const today = roundedMoney(toCover(kind, loan), loan.currencyCode);
  if (kind === 'RESCHEDULE') {
    return `${today} of the loan itself is left to repay. That stays the same: only the payments change. Interest already owed stays owed.`;
  }
  if (kind === 'RESTRUCTURE') {
    return `${today} would be repaid under the new payments if they started today. Interest is added every day until they do, so ask for a little more. Only what is owed on that day is used.`;
  }
  return `${today} is owed on this loan today. The new loan pays that off first, with its own charges, and the member gets the rest.`;
}

const day = (date: string) => formatBusinessDate(date, 'short');

/** The payments a loan has now beside those the member agreed to. */
export function paymentChanges(loan: Loan, offer: LoanOffer): RuleChange[] {
  const { payments, currencyCode } = loan;
  const { schedule } = offer.quote;
  const [first, last] = [schedule[0], schedule.at(-1)];
  return [
    {
      label: 'Payments left',
      before: payments ? String(payments.of - payments.paid) : '—',
      after: String(schedule.length),
    },
    {
      label: 'Each payment',
      before: payments?.next ? formatMoney(payments.next.amount, currencyCode) : '—',
      after: eachTime(offer.quote),
    },
    {
      label: 'Next payment',
      before: isLate(loan) ? 'Overdue' : payments?.next ? day(payments.next.on) : '—',
      after: first ? day(first.dueOn) : '—',
    },
    { label: 'Last payment', before: day(loan.endsOn), after: last ? day(last.dueOn) : '—' },
    {
      label: 'Interest a year',
      before: percent(loan.annualRate),
      after: percent(offer.annualRate),
    },
  ];
}

/** What is repaid under the new payments, as it stands today. */
export function carriedItems(kind: ChangeKind, loan: Loan): RuleItem[] {
  const money = (amount: string) => roundedMoney(amount, loan.currencyCode);
  const added = joinsTheLoan(loan);
  return [
    { label: 'Left of the loan', value: money(loan.owed.principal) },
    ...(kind === 'RESTRUCTURE' && isPositiveAmount(added)
      ? [{ label: 'Overdue interest and charges, added to it', value: money(added) }]
      : []),
    { label: 'Repaid under the new payments', value: money(toCover(kind, loan)) },
  ];
}
