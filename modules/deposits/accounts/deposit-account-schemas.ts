import { z } from 'zod';
import { compareAmounts, currencyFractionDigits, isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { INTEREST_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import type { ProductType } from '../products/deposit-product-contract';

/** The rules of the forms that open and change an account, read by the forms and by their Server
 * Actions. */

export const ACCOUNT_NAME_MAX = 100;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const text = z.string().trim();
const detailsShape = {
  name: text.max(ACCOUNT_NAME_MAX, `Keep this to ${String(ACCOUNT_NAME_MAX)} characters.`),
  childName: text.max(ACCOUNT_NAME_MAX, `Keep this to ${String(ACCOUNT_NAME_MAX)} characters.`),
  childBornOn: text,
  targetAmount: text,
  targetOn: text,
};
const openShape = {
  productId: z.uuid('Choose what to open.'),
  ...detailsShape,
  monthlyAmount: text,
  interestRoute: z.enum(['', ...INTEREST_ROUTES]),
};
export type DetailsFormValues = z.output<z.ZodObject<typeof detailsShape>>;
export type OpenAccountValues = z.output<z.ZodObject<typeof openShape>>;

/** What the typed values are checked against. */
export interface AccountTerms {
  type: ProductType;
  currencyCode: string;
  /** The business date (ISO), or `null` where only the platform knows it. */
  today: string | null;
  /** The least monthly amount of the by-laws, where it is known. */
  least?: string | null;
}

type Refuse = (field: string, message: string) => void;

/** The first thing wrong with an amount, or `null`. */
export function amountProblem(amount: string, currencyCode: string): string | null {
  if (!AMOUNT.test(amount)) return 'Enter an amount, such as 1500.';
  const decimals = (amount.split('.')[1] ?? '').replace(/0+$/, '').length;
  return decimals > currencyFractionDigits(currencyCode)
    ? 'Use no more decimals than the currency allows.'
    : null;
}

function checkDetails(values: DetailsFormValues, terms: AccountTerms, refuse: Refuse) {
  const { type, currencyCode, today } = terms;
  if (type === 'CHILDREN') {
    if (values.childName === '') refuse('childName', "Enter the child's name.");
    if (!DAY.test(values.childBornOn)) refuse('childBornOn', "Enter the child's date of birth.");
    else if (today !== null && values.childBornOn > today) {
      refuse('childBornOn', 'The date of birth can’t be in the future.');
    }
  }
  if (type === 'TARGET' && (values.targetAmount !== '' || values.targetOn !== '')) {
    const problem = amountProblem(values.targetAmount, currencyCode);
    if (problem) refuse('targetAmount', problem);
    else if (!isPositiveAmount(values.targetAmount)) {
      refuse('targetAmount', 'Enter an amount above zero.');
    }
    if (!DAY.test(values.targetOn)) refuse('targetOn', 'Enter the day to reach it by.');
    else if (today !== null && values.targetOn <= today) {
      refuse('targetOn', 'Choose a day after today.');
    }
  }
}

/** The first thing wrong with a monthly amount, or `null`. */
function monthlyProblem(amount: string, { currencyCode, least }: AccountTerms): string | null {
  return (
    amountProblem(amount, currencyCode) ??
    (least && compareAmounts(amount, least) < 0 ? 'This is below the least in the by-laws.' : null)
  );
}

const refusing =
  (context: z.RefinementCtx): Refuse =>
  (field, message) => {
    context.addIssue({ code: 'custom', path: [field], message });
  };

export const detailsFormSchema = (terms: AccountTerms) =>
  z.object(detailsShape).superRefine((values, context) => {
    checkDetails(values, terms, refusing(context));
  });

/** `terms` is `null` until a product is chosen, and then only that is asked for. */
export const openAccountSchema = (terms: AccountTerms | null) =>
  z.object(openShape).superRefine((values, context) => {
    if (terms === null) return;
    if (terms.type !== 'MEMBER_DEPOSIT') {
      checkDetails(values, terms, refusing(context));
    } else if (values.monthlyAmount !== '') {
      const problem = monthlyProblem(values.monthlyAmount, terms);
      if (problem) refusing(context)('monthlyAmount', problem);
    }
  });

export const monthlyAmountSchema = (terms: Omit<AccountTerms, 'type'>) =>
  z
    .object({ amount: text, from: text.regex(DAY, 'Choose a month.') })
    .superRefine((values, context) => {
      const problem = monthlyProblem(values.amount, { ...terms, type: 'MEMBER_DEPOSIT' });
      if (problem) refusing(context)('amount', problem);
    });
export type MonthlyAmountValues = z.output<ReturnType<typeof monthlyAmountSchema>>;

/** What the platform is told about a savings account: only what its kind has. */
export const detailsBody = (values: DetailsFormValues, type: ProductType) => ({
  name: values.name || null,
  child:
    type === 'CHILDREN'
      ? { name: values.childName, born_on: toWireDate(values.childBornOn) }
      : null,
  target:
    type === 'TARGET' && values.targetAmount !== ''
      ? { amount: values.targetAmount, target_on: toWireDate(values.targetOn) }
      : null,
});

export const openAccountBody = (values: OpenAccountValues, memberId: string, type: ProductType) =>
  type === 'MEMBER_DEPOSIT'
    ? {
        member_id: memberId,
        bosa_product_id: values.productId,
        monthly_amount: values.monthlyAmount || null,
        interest_route: values.interestRoute || null,
      }
    : {
        member_id: memberId,
        savings_product_id: values.productId,
        details: detailsBody(values, type),
      };
