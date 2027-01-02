import { canAnywhere, type PermissionHolder } from '@/auth/permissions';
import {
  absoluteAmount,
  compareAmounts,
  convertAmount,
  isPositiveAmount,
  sumAmounts,
} from '@/lib/accounting/money';
import type { StatusTone } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney, percent } from '../products/loan-product-rules';
import type {
  DeductionKind,
  Loan,
  LoanClearance,
  LoanInstalment,
  LoanKind,
  LoanMovement,
  LoanMovementType,
  LoanPayoutChannel,
  LoanStatus,
  RepaymentOutlook,
  RepaymentSource,
} from './loan-contract';

export const LOANS_API = '/api/v1/loans';
export const LOANS_PATH = '/loans/accounts';
export const loanPath = (loanId: string) => `${LOANS_PATH}/${loanId}`;
export const paymentsDuePath = (loanId: string) => `${loanPath(loanId)}/payments-due`;
export const historyPath = (loanId: string) => `${loanPath(loanId)}/history`;
export const loanPayoutsPath = (loanId: string) => `${loanPath(loanId)}/payouts`;
export const changesPath = (loanId: string) => `${loanPath(loanId)}/changes`;
export const loanStatementPath = (loanId: string) => `${loanPath(loanId)}/statement`;
export const memberLoansPath = (memberId: string) => `/members/${memberId}/loans`;
export const clearancePath = (loanId: string) => `${loanPath(loanId)}/clearance`;

export const LOAN_VIEW = 'loan.view';
/** A loan is read at its branch, so a grant at any branch opens the list. */
export const viewsLoans = (holder: PermissionHolder): boolean => canAnywhere(holder, LOAN_VIEW);
export const SCOPED_LOANS_NOTE =
  'You see the loans of your own branches only. Other branches may have more.';
export const BRANCHES_CAPPED_NOTE = 'Only the first 500 branches are listed in the Branch filter.';

export const STATUS_LABELS: Record<LoanStatus, string> = {
  ACTIVE: 'Running',
  CLOSED: 'Repaid',
  CANCELLED: 'Undone',
};
export const MOVEMENT_LABELS: Record<LoanMovementType, string> = {
  DISBURSEMENT: 'Paid out',
  CHARGE: 'Charge on the payout',
  REPAYMENT: 'Repayment',
  FEE: 'Charge',
  PENALTY: 'Penalty',
  WAIVER: 'Waived',
  ARREARS_CAPITALISED: 'Overdue amount added to the loan',
  OPENING: 'Brought in from the old system',
  REVERSAL: 'Undone',
};
export const SOURCE_LABELS: Record<RepaymentSource, string> = {
  RECEIPT: 'A receipt',
  DEPOSITS: "The member's deposits",
  SHARES: "The member's shares",
  NEW_LOAN: 'A new loan',
};
export const CHANNEL_LABELS: Record<LoanPayoutChannel, string> = {
  SAVINGS: 'Their savings',
  BANK: 'A bank account',
  MOBILE_MONEY: 'Mobile money',
  CHEQUE: 'A cheque',
};
export const KIND_LABELS: Record<LoanKind, string> = {
  NEW: 'New loan',
  TOP_UP: 'Top-up',
  REFINANCE: 'Another kind of loan',
  RESCHEDULE: 'New payment dates',
  RESTRUCTURE: 'Smaller payments',
};
/** Whether an application of this kind gives the same loan other payments. The other changes are new
 * loans, which pay the earlier one off. */
export const reschedules = (kind: LoanKind): boolean =>
  kind === 'RESCHEDULE' || kind === 'RESTRUCTURE';
export const DEDUCTION_LABELS: Record<DeductionKind, string> = {
  SHORT: 'Less than asked',
  EXCESS: 'More than asked',
  STOPPED: 'Nothing was deducted',
  LEFT_EMPLOYMENT: 'They no longer work there',
};

/** Interest is earned by the day, to six decimals; a person reads whole cents. */
export const roundedMoney = (amount: string, currencyCode: string) =>
  formatMoney(convertAmount(amount, '1', currencyCode), currencyCode);

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;
export const daysLateText = ({ daysLate }: Pick<Loan, 'daysLate'>) => `${days(daysLate)} late`;

export const isRunning = ({ status }: Pick<Loan, 'status'>) => status === 'ACTIVE';
export const isLate = (loan: Pick<Loan, 'status' | 'daysLate'>) =>
  isRunning(loan) && loan.daysLate > 0;

/** What a loan's chip says: how late it is before that it runs. */
export function loanChip(loan: Pick<Loan, 'status' | 'daysLate'>): {
  label: string;
  tone: StatusTone;
} {
  if (isLate(loan)) return { label: daysLateText(loan), tone: 'error' };
  return { label: STATUS_LABELS[loan.status], tone: isRunning(loan) ? 'success' : 'default' };
}

/** What is due by now and not paid. Fees and penalties are due as soon as they are charged. */
export const overdueOf = ({ principalDue, interestDue, owed }: Loan): string =>
  sumAmounts([principalDue, interestDue, owed.fees, owed.penalty]);

/** One row for each part of the debt: all that is owed of it and what is due by now. */
export function owedRows(loan: Loan) {
  const { owed } = loan;
  return [
    { label: 'The loan', owed: owed.principal, due: loan.principalDue },
    { label: 'Interest', owed: owed.interest, due: loan.interestDue },
    { label: 'Fees', owed: owed.fees, due: owed.fees },
    { label: 'Penalties', owed: owed.penalty, due: owed.penalty },
  ];
}

/** When the loan must be paid next, for a list's cell. */
export function nextPayment({ payments, currencyCode, ...loan }: Loan) {
  if (isLate(loan)) {
    return {
      amount: roundedMoney(overdueOf({ ...loan, payments, currencyCode }), currencyCode),
      when: 'Overdue',
    };
  }
  if (!payments?.next) return null;
  return {
    amount: formatMoney(payments.next.amount, currencyCode),
    when: formatBusinessDate(payments.next.on, 'short'),
  };
}

/** Where the loan stands, in facts. */
export function aboutItems(loan: Loan): { label: string; value: string }[] {
  const day = (date: string) => formatBusinessDate(date, 'short');
  const { payments, currencyCode } = loan;
  return [
    { label: 'Lent', value: `${formatMoney(loan.lent, currencyCode)} on ${day(loan.paidOutOn)}` },
    { label: 'Interest', value: `${percent(loan.annualRate)} a year` },
    ...(payments === null
      ? []
      : [
          {
            label: 'Next payment',
            value:
              payments.next === null
                ? 'None to come'
                : `${formatMoney(payments.next.amount, currencyCode)} on ${day(payments.next.on)}`,
          },
          { label: 'Payments made', value: `${payments.paid} of ${payments.of}` },
        ]),
    loan.closedOn === null
      ? { label: 'Last payment due', value: day(loan.endsOn) }
      : { label: 'Ended', value: day(loan.closedOn) },
  ];
}

export const overdueNote = (loan: Loan): string | undefined =>
  isLate(loan) && loan.lateSince !== null
    ? `${roundedMoney(overdueOf(loan), loan.currencyCode)} is overdue since ${formatBusinessDate(loan.lateSince, 'short')}.`
    : undefined;

/** Where an instalment of the plan in use stands. `null` for one still to come. */
export function instalmentChip(
  { number }: Pick<LoanInstalment, 'number'>,
  { payments, daysLate }: Pick<Loan, 'payments' | 'daysLate'>,
): { label: string; tone: StatusTone } | null {
  if (payments === null) return null;
  if (number <= payments.paid) return { label: 'Paid', tone: 'success' };
  if (number > payments.paid + 1) return null;
  return daysLate > 0 ? { label: 'Late', tone: 'error' } : { label: 'Next', tone: 'info' };
}

const signed = (amount: string, currencyCode: string): string => {
  const order = compareAmounts(amount, '0');
  if (order === 0) return '';
  return `${order === 1 ? '+' : '−'}${roundedMoney(absoluteAmount(amount), currencyCode)}`;
};
/** What a movement did to each part of the debt; nothing for a part it left alone. */
export const movementCells = ({ parts }: Pick<LoanMovement, 'parts'>, currencyCode: string) => ({
  loan: signed(parts.principal, currencyCode),
  interest: signed(parts.interest, currencyCode),
  other: signed(sumAmounts([parts.fees, parts.penalty]), currencyCode),
});

/** A statement's two columns. */
export function addedRepaid(amount: string, currencyCode: string) {
  const text = formatMoney(absoluteAmount(amount), currencyCode);
  return isPositiveAmount(amount) ? { added: text, repaid: '' } : { added: '', repaid: text };
}

/** What a statement leaves out, because it follows the loan itself. */
export const besideTheLoan = ({ owed, currencyCode }: Loan) =>
  (
    [
      ['Interest', owed.interest],
      ['Fees', owed.fees],
      ['Penalties', owed.penalty],
    ] as const
  ).map(([label, amount]) => ({ label, value: roundedMoney(amount, currencyCode) }));

/** What makes up the amount that closes the loan today. */
export const clearanceRows = ({ owed, charges }: LoanClearance) => [
  { label: 'The loan', amount: owed.principal },
  { label: 'Interest up to yesterday', amount: owed.interest },
  { label: 'Fees', amount: owed.fees },
  { label: 'Penalties', amount: owed.penalty },
  ...charges.map(({ name, amount }) => ({ label: name, amount })),
];

/** What a repayment changes, in the words a teller reads out. */
export function outlookText(outlook: RepaymentOutlook): string {
  const { before, after, currencyCode } = outlook;
  const charges = outlook.charges.map(
    ({ name, amount }) => `${name}, ${formatMoney(amount, currencyCode)}`,
  );
  const included = charges.length > 0 ? ` It includes ${charges.join(' and ')}.` : '';
  if (outlook.clears) return `This clears the loan.${included}`;
  if (!outlook.changesPlan) {
    return 'This counts towards the payments that are due, and the rest stays as planned.';
  }
  const fewer = before.payments - after.payments;
  const end =
    after.endsOn === null || fewer <= 0
      ? 'The loan ends as planned.'
      : `The loan ends on ${formatBusinessDate(after.endsOn, 'short')}, ${String(fewer)} ${fewer === 1 ? 'payment' : 'payments'} sooner.`;
  if (before.nextAmount === null || after.nextAmount === null) return end;
  const now = formatMoney(after.nextAmount, currencyCode);
  const next =
    compareAmounts(before.nextAmount, after.nextAmount) === 0
      ? `Each payment stays ${now}.`
      : `The next payment becomes ${now} instead of ${formatMoney(before.nextAmount, currencyCode)}.`;
  return `${end} ${next}`;
}
