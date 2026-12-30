import { z } from 'zod';
import { isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { csvCell } from '@/modules/accounting/opening-balances/opening-detail-csv';
import { amountProblem } from '../accounts/deposit-account-schemas';
import { ROLL_INSTRUCTIONS } from './deposit-opening-contract';
import { depositCsvHeader } from './deposit-opening-csv';
import { isPercent, type TermKind } from './deposit-opening-rules';

/** The forms' rules, read by the forms and by their Server Actions. */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const text = z.string().trim();
const day = z.union([z.literal(''), z.iso.date('Choose a valid date.')]);

/** What the typed values are checked against; what is `null` only the platform knows. */
export interface OpeningTerms {
  currencyCode: string | null;
  /** The batch's opening date (ISO). */
  openingDate: string | null;
  term: TermKind;
}
export const UNKNOWN_TERMS: OpeningTerms = {
  currencyCode: null,
  openingDate: null,
  term: 'UNKNOWN',
};

const amount = ({ currencyCode }: OpeningTerms) =>
  text.superRefine((value, context) => {
    const refuse = (message: string) => {
      context.addIssue({ code: 'custom', message });
    };
    const problem = moneyProblem(value, currencyCode);
    if (problem) refuse(problem);
    else if (!isPositiveAmount(value)) refuse('Enter an amount above zero.');
  });
/** Money that may be left out. */
const optionalAmount = ({ currencyCode }: OpeningTerms) =>
  text.superRefine((value, context) => {
    const problem = value === '' ? null : moneyProblem(value, currencyCode);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  });

function moneyProblem(value: string, currencyCode: string | null): string | null {
  if (currencyCode !== null) return amountProblem(value, currencyCode);
  return AMOUNT.test(value) ? null : 'Enter an amount, such as 1500.';
}

const whoAndWhat = {
  memberNumber: csvCell("Enter the member's number.", 40),
  productCode: csvCell('Choose the product.', 20),
};

export const bosaAmountFields = {
  amount: amount(UNKNOWN_TERMS),
  monthlyAmount: optionalAmount(UNKNOWN_TERMS),
};
export const bosaOpeningSchema = (terms: OpeningTerms) =>
  z.object({ ...whoAndWhat, amount: amount(terms), monthlyAmount: optionalAmount(terms) });
export type BosaOpeningValues = z.output<ReturnType<typeof bosaOpeningSchema>>;

const savingsShape = (terms: OpeningTerms) => ({
  amount: amount(terms),
  lastActivityOn: day,
  accruedInterest: optionalAmount(terms),
  ratePercent: text,
  placedOn: day,
  maturesOn: day,
  instruction: z.enum(['', ...ROLL_INSTRUCTIONS]),
});
type SavingsDetails = z.output<z.ZodObject<ReturnType<typeof savingsShape>>>;

const TERM_FIELDS = ['ratePercent', 'placedOn', 'maturesOn', 'instruction'] as const;

function checkSavings(
  values: SavingsDetails,
  { openingDate, term }: OpeningTerms,
  context: z.RefinementCtx,
) {
  const refuse = (field: keyof SavingsDetails, message: string) => {
    context.addIssue({ code: 'custom', path: [field], message });
  };
  const after = (value: string) => openingDate !== null && value > openingDate;
  if (after(values.lastActivityOn)) {
    refuse('lastActivityOn', 'Choose the opening date or an earlier day.');
  }
  const stated = TERM_FIELDS.some((field) => values[field] !== '');
  if (term === 'NONE' || (term === 'UNKNOWN' && !stated)) return;
  if (!isPercent(values.ratePercent)) refuse('ratePercent', 'Enter a percentage from 0 to 100.');
  if (values.placedOn === '') refuse('placedOn', 'Enter the day it started.');
  else if (after(values.placedOn)) {
    refuse('placedOn', 'Choose the opening date or an earlier day.');
  }
  if (term !== 'FIXED') return;
  if (values.maturesOn === '') refuse('maturesOn', 'Enter the day it ends.');
  else if (openingDate !== null && values.maturesOn <= openingDate) {
    refuse('maturesOn', 'Choose a day after the opening date.');
  }
  if (values.instruction === '') refuse('instruction', 'Choose what happens when it ends.');
}

/** Leaves out what the account's kind doesn't have: it was typed before another product was chosen. */
const ownTerm = <V extends SavingsDetails>(values: V, { term }: OpeningTerms): V => ({
  ...values,
  ...(term === 'NONE' ? { ratePercent: '', placedOn: '' } : {}),
  ...(term === 'NONE' || term === 'CALL' ? { maturesOn: '', instruction: '' } : {}),
});

/** What can change on a savings line that is there already. */
export const savingsDetailsSchema = (terms: OpeningTerms) =>
  z
    .object(savingsShape(terms))
    .superRefine((values, context) => {
      checkSavings(values, terms, context);
    })
    .transform((values) => ownTerm(values, terms));
export type SavingsDetailsValues = z.output<ReturnType<typeof savingsDetailsSchema>>;

export const savingsOpeningSchema = (terms: OpeningTerms) =>
  z
    .object({
      ...whoAndWhat,
      oldAccountNumber: text
        .min(1, { error: 'Enter the old account number.', abort: true })
        .regex(
          /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/,
          'Use letters, digits, spaces and . / _ - only, up to 60 characters.',
        ),
      ...savingsShape(terms),
    })
    .superRefine((values, context) => {
      checkSavings(values, terms, context);
    })
    .transform((values) => ownTerm(values, terms));
export type SavingsOpeningValues = z.output<ReturnType<typeof savingsOpeningSchema>>;

const wireDay = (value: string) => (value === '' ? '' : toWireDate(value));

/** One member as the import's file, which is the way that finds a member by their number. */
export const bosaCsv = (values: BosaOpeningValues): string =>
  `${depositCsvHeader('bosa')}\n${[
    values.memberNumber,
    values.productCode,
    values.amount,
    values.monthlyAmount,
  ].join(',')}`;

export const savingsCsv = (values: SavingsOpeningValues): string =>
  `${depositCsvHeader('savings')}\n${[
    values.memberNumber,
    values.productCode,
    values.oldAccountNumber,
    values.amount,
    wireDay(values.lastActivityOn),
    values.accruedInterest,
    values.ratePercent,
    wireDay(values.placedOn),
    wireDay(values.maturesOn),
    values.instruction,
  ].join(',')}`;

/** A savings line as the platform takes it, less who and what it is for. */
export const savingsLineBody = (values: SavingsDetailsValues) => ({
  amount: values.amount,
  last_activity_on: wireDay(values.lastActivityOn) || null,
  accrued_interest: values.accruedInterest || null,
  term:
    values.ratePercent === ''
      ? null
      : {
          rate_percent: values.ratePercent,
          placed_on: wireDay(values.placedOn),
          matures_on: wireDay(values.maturesOn) || null,
          instruction: values.instruction || null,
        },
});
