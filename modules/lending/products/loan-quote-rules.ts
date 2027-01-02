import { compareAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { RuleItem } from '@/lib/rule-changes';
import type { Frequency, LoanQuote, LoanRules, LoanVersion } from './loan-product-contract';
import { formatMoney, percent, TIMING_LABELS } from './loan-product-rules';

export const CALCULATOR_PATH = '/loans/calculator';
export const calculatorPath = (productId: string) => `${CALCULATOR_PATH}?product=${productId}`;

/** What is asked of the calculator. Nothing here is about a person, so it may be an address. */
export interface QuoteQuestion {
  amount: string;
  instalments: number;
  /** ISO; `null` for the business date. */
  startsOn: string | null;
}

/**
 * The address's question, with every amount that the form takes, or `null` while it asks none or was
 * put together by hand.
 */
export function questionOf(params: URLSearchParams): QuoteQuestion | null {
  const amount = params.get('amount') ?? '';
  const instalments = params.get('instalments') ?? '';
  const startsOn = params.get('starts_on');
  if (!/^\d{1,17}(\.\d{1,6})?$/.test(amount) || !/^\d{1,3}$/.test(instalments)) return null;
  if (startsOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return null;
  return { amount, instalments: Number(instalments), startsOn };
}

/** What the product lends, beside the field. */
export const amountBounds = (
  { amountMin, amountMax }: Pick<LoanRules, 'amountMin' | 'amountMax'>,
  currencyCode: string,
) => `From ${formatMoney(amountMin, currencyCode)} to ${formatMoney(amountMax, currencyCode)}.`;
export const instalmentBounds = ({
  instalmentsMin,
  instalmentsMax,
}: Pick<LoanRules, 'instalmentsMin' | 'instalmentsMax'>) =>
  instalmentsMin === instalmentsMax
    ? `Always ${instalmentsMin}.`
    : `From ${instalmentsMin} to ${instalmentsMax}.`;

/** Why the platform has no answer, in words for the field it names. */
export function quoteProblem(
  field: string | undefined,
  { rules, currencyCode }: Pick<LoanVersion, 'rules' | 'currencyCode'>,
): string | null {
  if (field === 'amount') {
    return `This amount can't be worked out. ${amountBounds(rules, currencyCode)} It must also cover its charges.`;
  }
  if (field === 'instalments') return `This product has no such loan. ${instalmentBounds(rules)}`;
  if (field === 'starts_on') return 'Choose the business date or a later day, within a year.';
  return null;
}

const EACH: Record<Frequency, string> = {
  WEEKLY: 'Each week',
  FORTNIGHTLY: 'Every two weeks',
  MONTHLY: 'Each month',
  QUARTERLY: 'Every three months',
};

/** What a member pays each time. The last payment takes what rounding left, so it is not counted. */
export function eachTime({ schedule, currencyCode }: LoanQuote): string {
  const totals = (schedule.length > 1 ? schedule.slice(0, -1) : schedule).map(({ total }) => total);
  const ordered = totals.toSorted(compareAmounts);
  const [least, most] = [ordered[0], ordered.at(-1)];
  if (least === undefined || most === undefined) return '—';
  return compareAmounts(least, most) === 0
    ? formatMoney(least, currencyCode)
    : `${formatMoney(least, currencyCode)} to ${formatMoney(most, currencyCode)}`;
}

/** The five figures a member asks about. */
export const quoteFigures = (quote: LoanQuote, frequency: Frequency): RuleItem[] => [
  { label: EACH[frequency], value: eachTime(quote) },
  { label: 'Member gets', value: formatMoney(quote.netPayout, quote.currencyCode) },
  { label: 'Interest in all', value: formatMoney(quote.totalInterest, quote.currencyCode) },
  { label: 'Pays back in all', value: formatMoney(quote.totalPayable, quote.currencyCode) },
  { label: 'Yearly cost, with charges', value: percent(quote.yearlyCost) },
];

export const chargeRows = (quote: LoanQuote) =>
  quote.charges.map(({ code, name, timing, amount }) => ({
    code,
    name,
    paid: TIMING_LABELS[timing],
    amount: formatMoney(amount, quote.currencyCode),
  }));

export const paymentRows = (quote: LoanQuote) =>
  quote.schedule.map((line) => ({
    number: line.number,
    dueOn: formatBusinessDate(line.dueOn, 'short'),
    amounts: [line.principal, line.interest, line.charges, line.total, line.left].map((amount) =>
      formatMoney(amount, quote.currencyCode),
    ),
  }));

export const PAYMENT_COLUMNS = ['Loan', 'Interest', 'Charges', 'To pay', 'Still owed'] as const;
export const NO_PROMISE = 'Nothing is saved, and it is no promise to the member.';

const greater = (a: string, b: string) => (compareAmounts(a, b) > 0 ? a : b);
const smaller = (a: string, b: string) => (compareAmounts(a, b) < 0 ? a : b);

/** One loan that every one of [rules] allows, as near to 100,000 over 12 instalments as they let it. */
export function exampleLoan(rules: readonly LoanRules[]): Omit<QuoteQuestion, 'startsOn'> | null {
  const least = rules.map(({ amountMin }) => amountMin).reduce(greater);
  const most = rules.map(({ amountMax }) => amountMax).reduce(smaller);
  const fewest = Math.max(...rules.map(({ instalmentsMin }) => instalmentsMin));
  const longest = Math.min(...rules.map(({ instalmentsMax }) => instalmentsMax));
  if (compareAmounts(least, most) > 0 || fewest > longest) return null;
  return {
    amount: smaller(greater('100000', least), most),
    instalments: Math.min(Math.max(12, fewest), longest),
  };
}
