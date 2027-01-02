import { z } from 'zod';
import { compareAmounts, isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { csvCell } from '@/modules/accounting/opening-balances/opening-detail-csv';
import { amountProblem } from '../products/loan-product-schemas';
import { LOAN_CSV_HEADER } from './loan-opening-csv';

/** The form's rules, read by the form and by its Server Actions. The platform's `LoanOpeningJudge`
 * holds the same ones. */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const text = z.string().trim();
const day = z.union([z.literal(''), z.iso.date('Choose a valid date.')]);

/** What the typed values are checked against; what is `null` only the platform knows. */
export interface LoanOpeningTerms {
  currencyCode: string | null;
  /** The batch's opening date (ISO). */
  openingDate: string | null;
}
export const UNKNOWN_TERMS: LoanOpeningTerms = { currencyCode: null, openingDate: null };

function moneyProblem(value: string, currencyCode: string | null): string | null {
  if (!AMOUNT.test(value)) return 'Enter an amount, such as 1500.';
  return currencyCode !== null && isPositiveAmount(value)
    ? amountProblem(value, currencyCode)
    : null;
}

const checked = (problemOf: (value: string) => string | null) =>
  text.superRefine((value, context) => {
    const message = problemOf(value);
    if (message !== null) context.addIssue({ code: 'custom', message });
  });
const amount = ({ currencyCode }: LoanOpeningTerms) =>
  checked(
    (value) =>
      moneyProblem(value, currencyCode) ??
      (isPositiveAmount(value) ? null : 'Enter an amount above zero.'),
  );
/** Money that may be left out. */
const optionalAmount = ({ currencyCode }: LoanOpeningTerms) =>
  checked((value) => (value === '' ? null : moneyProblem(value, currencyCode)));
const count = (most: number, missing: string | null) =>
  checked((value) => {
    if (value === '') return missing;
    return /^\d{1,3}$/.test(value) && Number(value) <= most
      ? null
      : `Enter a whole number from 0 to ${String(most)}.`;
  });

const shape = (terms: LoanOpeningTerms) => ({
  paidOutOn: day,
  originalPrincipal: amount(terms),
  principal: amount(terms),
  accruedInterest: optionalAmount(terms),
  fees: optionalAmount(terms),
  penalties: optionalAmount(terms),
  principalOverdue: optionalAmount(terms),
  interestOverdue: optionalAmount(terms),
  overdueSince: day,
  annualRate: checked((value) =>
    /^\d{1,3}(\.\d{1,6})?$/.test(value) && compareAmounts(value, '200') !== 1
      ? null
      : 'Enter a percentage from 0 to 200.',
  ),
  instalmentsLeft: count(600, 'Enter how many payments are left, or 0.'),
  nextDueOn: day,
  timesRestructured: count(99, null),
  pledgedAmount: optionalAmount(terms),
});
type Details = z.output<z.ZodObject<ReturnType<typeof shape>>>;

const orZero = (value: string) => (AMOUNT.test(value) ? value : '0');
const above = (one: string, other: string) => compareAmounts(orZero(one), orZero(other)) === 1;

/** What doesn't fit together. Each problem is said at the later of its fields, so that it is on the
 * step where it can first be seen. */
function check(values: Details, { openingDate }: LoanOpeningTerms, context: z.RefinementCtx) {
  const refuse = (field: keyof Details, message: string) => {
    context.addIssue({ code: 'custom', path: [field], message });
  };
  const { paidOutOn, overdueSince, nextDueOn } = values;
  if (paidOutOn === '') refuse('paidOutOn', 'Enter the day it was paid out.');
  else if (openingDate !== null && paidOutOn >= openingDate) {
    refuse('paidOutOn', 'Choose a day before the opening date.');
  }
  if (
    isPositiveAmount(orZero(values.originalPrincipal)) &&
    above(values.principal, values.originalPrincipal)
  ) {
    refuse('principal', "This can't be more than what was lent.");
  }
  if (above(values.principalOverdue, values.principal)) {
    refuse('principalOverdue', "This can't be more than what is still owed.");
  }
  if (above(values.interestOverdue, values.accruedInterest)) {
    refuse('interestOverdue', "This can't be more than the interest owed.");
  }
  const late = above(values.principalOverdue, '0') || above(values.interestOverdue, '0');
  if (late && overdueSince === '') refuse('overdueSince', 'Enter since when it is late.');
  else if (!late && overdueSince !== '') {
    refuse('overdueSince', 'Clear this: nothing above is late.');
  } else if (overdueSince !== '' && openingDate !== null && overdueSince > openingDate) {
    refuse('overdueSince', 'Choose the opening date or an earlier day.');
  } else if (overdueSince !== '' && paidOutOn !== '' && overdueSince <= paidOutOn) {
    refuse('overdueSince', 'Choose a day after the loan was paid out.');
  }
  if (!/^\d{1,3}$/.test(values.instalmentsLeft)) return;
  const all =
    !above(values.principal, values.principalOverdue) &&
    !above(values.accruedInterest, values.interestOverdue);
  if (Number(values.instalmentsLeft) === 0) {
    if (!all) {
      refuse(
        'instalmentsLeft',
        'With no payments left, everything that is owed is late. Correct what is late, or enter how many are left.',
      );
    }
    if (nextDueOn !== '') refuse('nextDueOn', 'Clear this: no payments are left.');
    return;
  }
  if (above(values.principal, '0') && !above(values.principal, values.principalOverdue)) {
    refuse('instalmentsLeft', 'All that is still owed is late, so no payments are left. Enter 0.');
  }
  if (nextDueOn === '') refuse('nextDueOn', 'Enter when the next payment is due.');
  else if (openingDate !== null && nextDueOn <= openingDate) {
    refuse('nextDueOn', 'Choose a day after the opening date.');
  }
}

/** What can change on a loan that is there already. */
export const loanDetailsSchema = (terms: LoanOpeningTerms) =>
  z.object(shape(terms)).superRefine((values, context) => {
    check(values, terms, context);
  });
export type LoanDetailsValues = z.output<ReturnType<typeof loanDetailsSchema>>;

export const loanOpeningSchema = (terms: LoanOpeningTerms) =>
  z
    .object({
      memberNumber: csvCell("Enter the member's number.", 40),
      productCode: csvCell('Choose the product.', 20),
      oldLoanNumber: text
        .min(1, { error: 'Enter the old loan number.', abort: true })
        .regex(
          /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/,
          'Use letters, digits, spaces and . / _ - only, up to 60 characters.',
        ),
      ...shape(terms),
    })
    .superRefine((values, context) => {
      check(values, terms, context);
    });
export type LoanOpeningValues = z.output<ReturnType<typeof loanOpeningSchema>>;

const wireDay = (value: string) => (value === '' ? '' : toWireDate(value));

/** One loan as the import's file, which is the way that finds a member by their number. */
export const loanCsv = (values: LoanOpeningValues): string =>
  `${LOAN_CSV_HEADER}\n${[
    values.memberNumber,
    values.productCode,
    values.oldLoanNumber,
    wireDay(values.paidOutOn),
    values.originalPrincipal,
    values.principal,
    values.accruedInterest,
    values.fees,
    values.penalties,
    values.principalOverdue,
    values.interestOverdue,
    wireDay(values.overdueSince),
    values.annualRate,
    values.instalmentsLeft,
    wireDay(values.nextDueOn),
    values.timesRestructured,
    values.pledgedAmount,
  ].join(',')}`;

/** A loan's line as the platform takes it, less who and what it is for. */
export const loanLineBody = (values: LoanDetailsValues) => ({
  paid_out_on: wireDay(values.paidOutOn),
  original_principal: values.originalPrincipal,
  principal: values.principal,
  accrued_interest: values.accruedInterest || null,
  fees: values.fees || null,
  penalties: values.penalties || null,
  principal_overdue: values.principalOverdue || null,
  interest_overdue: values.interestOverdue || null,
  overdue_since: wireDay(values.overdueSince) || null,
  annual_rate: values.annualRate,
  instalments_left: Number(values.instalmentsLeft),
  next_due_on: wireDay(values.nextDueOn) || null,
  times_restructured: Number(values.timesRestructured || '0'),
  pledged_amount: values.pledgedAmount || null,
});
