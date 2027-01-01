import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import type { LoanRules } from '../products/loan-product-contract';
import { amountProblem } from '../products/loan-product-schemas';
import { amountBounds, instalmentBounds } from '../products/loan-quote-rules';
import {
  DOCUMENT_TYPES,
  MARITAL_STATUSES,
  type Application,
  type Finances,
} from './application-contract';

/** The application form's rules, read by the form and by its Server Action (platform `LoanRequest` and
 * `ApplicantFinances`). Only the loan itself has to be stated: the rest can wait until it is sent. */

export const PURPOSE_MAX = 500;
export const LENDER_MAX = 200;
export const OTHER_LOANS_MAX = 50;
const INSTALMENTS_MAX = 3650;
const DEPENDANTS_MAX = 99;

/** What a product in force lends, for the form's own bounds. The platform checks them when the
 * application is sent, by the rules in force then. */
export interface LoanBounds {
  currencyCode: string;
  rules: Pick<LoanRules, 'amountMin' | 'amountMax' | 'instalmentsMin' | 'instalmentsMax'>;
  /** Said of the amount where the product's own bounds don't hold: it has to cover a running loan. */
  amountHelp?: string;
}
export const amountHelp = ({ rules, currencyCode, amountHelp: own }: LoanBounds): string =>
  own ?? amountBounds(rules, currencyCode);
export type BoundsOf = (productId: string) => LoanBounds | undefined;

const text = z.string().trim();
const MONEY = /^\d{1,17}(\.\d{1,6})?$/;
const moneyProblem = (value: string): string | null =>
  value === '' || MONEY.test(value) ? null : 'Enter an amount, such as 25000, or leave it blank.';
const optionalMoney = text.superRefine((value, context) => {
  const problem = moneyProblem(value);
  if (problem !== null) context.addIssue({ code: 'custom', message: problem });
});

export const otherLoanSchema = z.object({
  lender: text
    .min(1, 'Enter who lent it.')
    .max(LENDER_MAX, `Keep the name to ${LENDER_MAX} characters.`),
  outstanding: text.regex(MONEY, 'Enter what is still owed, such as 40000.'),
  monthlyInstalment: text.regex(MONEY, 'Enter what is paid each month, or 0.'),
});
export type OtherLoanValues = z.output<typeof otherLoanSchema>;
export const NEW_OTHER_LOAN: OtherLoanValues = {
  lender: '',
  outstanding: '',
  monthlyInstalment: '',
};

const shape = {
  productId: z.uuid('Choose the loan.'),
  amount: text,
  instalments: text,
  purpose: text.max(PURPOSE_MAX, `Keep it to ${PURPOSE_MAX} characters.`),
  activity: z.string().regex(/^([A-Z][A-Z0-9_]{0,59})?$/, 'Choose one of the list.'),
  insider: z.enum(['', 'yes', 'no']),
  consent: z.boolean(),
  income: optionalMoney,
  deductions: optionalMoney,
  expenses: optionalMoney,
  assets: optionalMoney,
  maritalStatus: z.enum(['', ...MARITAL_STATUSES]),
  dependants: text.regex(/^\d{0,2}$/, `Enter a whole number up to ${DEPENDANTS_MAX}.`),
  owesOthers: z.enum(['', 'yes', 'no']),
  otherLoans: z
    .array(otherLoanSchema)
    .max(OTHER_LOANS_MAX, `At most ${OTHER_LOANS_MAX} loans can be listed.`),
};

/** The whole application. Without [boundsOf], as in the Server Action, only what can be told without
 * the product is checked. */
export function applicationFormSchema(boundsOf: BoundsOf = () => undefined) {
  return z.object(shape).superRefine((values, context) => {
    const say = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    const bounds = boundsOf(values.productId);
    // Three decimals is the most any currency has; the platform knows this one's.
    const amount = amountProblem(values.amount, bounds?.currencyCode ?? 'KWD');
    if (amount !== null) say('amount', amount);
    else if (
      bounds &&
      (compareAmounts(values.amount, bounds.rules.amountMin) < 0 ||
        compareAmounts(values.amount, bounds.rules.amountMax) > 0)
    ) {
      say('amount', amountHelp(bounds));
    }
    const count = /^\d{1,4}$/.test(values.instalments) ? Number(values.instalments) : 0;
    if (count < 1 || count > INSTALMENTS_MAX)
      say('instalments', 'Enter how many payments, such as 12.');
    else if (
      bounds &&
      (count < bounds.rules.instalmentsMin || count > bounds.rules.instalmentsMax)
    ) {
      say('instalments', instalmentBounds(bounds.rules));
    }
    if (values.owesOthers === 'yes' && values.otherLoans.length === 0) {
      say('owesOthers', 'Add each loan, or choose No.');
    }
  });
}
export type ApplicationFormValues = z.input<ReturnType<typeof applicationFormSchema>>;
export type ApplicationFormOutput = z.output<ReturnType<typeof applicationFormSchema>>;

const NO_FINANCES = {
  income: '',
  deductions: '',
  expenses: '',
  assets: '',
  maritalStatus: '',
  dependants: '',
  owesOthers: '',
  otherLoans: [],
} as const;

export const newApplication = (productId: string, amount = ''): ApplicationFormValues => ({
  productId,
  amount,
  instalments: '',
  purpose: '',
  activity: '',
  insider: '',
  consent: false,
  ...NO_FINANCES,
  otherLoans: [],
});

/** The form of a draft as it stands. Without [finances], they are left as they are. */
export const draftValues = (
  application: Application,
  finances: Finances | null,
): ApplicationFormValues => ({
  productId: application.productId,
  amount: application.amount,
  instalments: String(application.instalments),
  purpose: application.purpose ?? '',
  activity: application.activity ?? '',
  insider: application.insiderDeclared === null ? '' : application.insiderDeclared ? 'yes' : 'no',
  consent: application.creditConsent === true,
  ...(finances === null
    ? { ...NO_FINANCES, otherLoans: [] }
    : {
        income: finances.income ?? '',
        deductions: finances.deductions ?? '',
        expenses: finances.expenses ?? '',
        assets: finances.assets ?? '',
        maritalStatus: finances.maritalStatus ?? '',
        dependants: finances.dependants === null ? '' : String(finances.dependants),
        owesOthers:
          finances.otherLoans === null ? '' : finances.otherLoans.length === 0 ? 'no' : 'yes',
        otherLoans: (finances.otherLoans ?? []).map((loan) => ({ ...loan })),
      }),
});

const orNull = (value: string) => (value === '' ? null : value);

/** What the platform is told. Finances that are left out stay as they are; given, they replace all. */
export function applicationAnswers(values: ApplicationFormOutput, withFinances: boolean) {
  return {
    amount: values.amount,
    instalments: Number(values.instalments),
    purpose: orNull(values.purpose),
    economic_sector: orNull(values.activity),
    insider_declared: values.insider === '' ? null : values.insider === 'yes',
    credit_consent: values.consent ? true : null,
    ...(withFinances && {
      finances: {
        marital_status: orNull(values.maritalStatus),
        dependants: values.dependants === '' ? null : Number(values.dependants),
        monthly_income: orNull(values.income),
        monthly_deductions: orNull(values.deductions),
        monthly_expenses: orNull(values.expenses),
        assets_value: orNull(values.assets),
        // An empty list says that there are none.
        other_loans:
          values.owesOthers === ''
            ? null
            : values.owesOthers === 'no'
              ? []
              : values.otherLoans.map((loan) => ({
                  lender: loan.lender,
                  outstanding: loan.outstanding,
                  monthly_instalment: loan.monthlyInstalment,
                })),
      },
    }),
  };
}

/** What goes with a paper, which travels beside it. */
export const paperUploadSchema = z.object({
  type: z
    .string()
    .refine((type) => DOCUMENT_TYPES.some((known) => known === type), 'Choose what it is.'),
});
