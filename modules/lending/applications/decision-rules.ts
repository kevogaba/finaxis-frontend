import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import type { RuleItem } from '@/lib/rule-changes';
import { formatMoney } from '../products/loan-product-rules';
import type {
  ApplicationDetail,
  Appraisal,
  Check,
  Outcome,
  RefusalCode,
  ReviewedStage,
  ReviewStage,
} from './application-contract';
import { openStage, STAGE_CODES, stagesNow } from './application-rules';

/** What is asked at each step: the button that opens its page, the page's title, and what a yes is
 * called and means there. */
export const STAGE_WORDS: Record<
  ReviewStage,
  { open: string; title: string; outcome: Outcome; yes: string; help: string }
> = {
  EMPLOYER_CONFIRMATION: {
    open: 'Confirm the employment',
    title: 'Confirm the employment',
    outcome: 'CONFIRM',
    yes: 'The employer confirms it',
    help: 'They work there, and the pay and what is taken off it are as stated.',
  },
  APPRAISAL: {
    open: 'Check it',
    title: 'Check the application',
    outcome: 'CONFIRM',
    yes: 'Pass it on',
    help: 'The checks below are kept with your name, and the next step starts.',
  },
  SECURITY_CONFIRMATION: {
    open: 'Confirm the security',
    title: 'Confirm the security',
    outcome: 'CONFIRM',
    yes: 'The security is enough',
    help: 'Nothing is kept back from the member before they sign.',
  },
  RECOMMENDATION: {
    open: 'Recommend or not',
    title: 'Recommend this loan?',
    outcome: 'RECOMMEND',
    yes: 'Recommend it',
    help: 'The people who approve see what you write.',
  },
  APPROVAL: {
    open: 'Approve or refuse',
    title: 'Approve this loan?',
    outcome: 'APPROVE',
    yes: 'Approve it',
    help: 'When no step is left after yours, this makes the offer to the member.',
  },
  COMMITTEE: {
    open: 'Vote',
    title: 'Credit committee vote',
    outcome: 'APPROVE',
    yes: 'Yes',
    help: 'When no step is left after this one, the last yes makes the offer to the member.',
  },
  BOARD: {
    open: 'Vote',
    title: 'Board vote',
    outcome: 'APPROVE',
    yes: 'Yes',
    help: 'When no step is left after this one, the last yes makes the offer to the member.',
  },
};

/** What the member reads in the message about a refusal (platform `LoanMessageWords`). */
export const REFUSAL_MESSAGES: Record<RefusalCode, string> = {
  INCOME_TOO_LOW: 'your income does not cover the instalments',
  DEPOSITS_TOO_LOW: 'your deposits are too low for this loan',
  SHARES_TOO_LOW: 'your share capital is too low',
  MEMBERSHIP_TOO_SHORT: 'you have not been a member long enough',
  TOO_MUCH_DEBT: 'you already owe too much',
  REPAYMENT_HISTORY: 'a loan of yours was or is paid late',
  SECURITY_INSUFFICIENT: 'the security for the loan is not enough',
  INFORMATION_NOT_PROVEN: 'some of what the application says is not proven',
  PURPOSE_NOT_FINANCED: 'we do not lend for this purpose',
  FUNDS_NOT_AVAILABLE: 'we have no funds for this loan now',
  OTHER: 'our office will explain it to you',
};

const decisionsNow = (detail: ApplicationDetail) =>
  stagesNow(detail).flatMap(({ decisions }) => decisions);

/** The step the reader can decide at now, if there is one. Nobody decides who wrote it down, sent it
 * or decided already in this round, and no setting changes that. The platform also bars the
 * applicant and their relatives, which a page can't tell. */
export function stageToDecide(
  detail: ApplicationDetail,
  userId: string | undefined,
  holder: PermissionHolder,
): ReviewedStage | undefined {
  const { application } = detail;
  const stage = application.status === 'IN_REVIEW' ? openStage(detail) : undefined;
  if (stage === undefined || userId === undefined) return undefined;
  const tookPart =
    application.capturedBy === userId ||
    application.submittedBy === userId ||
    decisionsNow(detail).some(({ by }) => by === userId);
  return !tookPart && canActAtBranch(holder, STAGE_CODES[stage.type], application.branchId)
    ? stage
    : undefined;
}

/** What would be lent as it stands: what was asked for, or the less that somebody agreed to. */
export const amountNow = ({
  amount,
  approvedAmount,
}: Pick<ApplicationDetail['application'], 'amount' | 'approvedAmount'>): string =>
  approvedAmount ?? amount;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
/** What is wrong with looking at the loan at `amount`, or null. More than is asked for can't be lent:
 * the application has to go back for that. */
export function amountToCheckProblem(amount: string, now: string): string | null {
  if (!AMOUNT.test(amount) || compareAmounts(amount, '0') <= 0) {
    return 'Enter an amount, such as 25000.';
  }
  return compareAmounts(amount, now) > 0
    ? 'This is more than was asked for. To lend more, send the application back.'
    : null;
}

/** The checks that fail and that somebody may set aside, less those set aside in this round already. */
export function checksToSetAside(detail: ApplicationDetail, appraisal: Appraisal): Check[] {
  const done = new Set(decisionsNow(detail).flatMap(({ overridden }) => overridden));
  return appraisal.findings
    .filter(({ passed, overridable, rule }) => !passed && overridable && !done.has(rule))
    .map(({ rule }) => rule);
}

/** Whether the law itself is against the loan at this amount. */
export const againstTheLaw = ({ findings }: Appraisal): boolean =>
  findings.some(({ passed, overridable }) => !passed && !overridable);

/** The figures behind the checks. */
export function figureItems({ figures, monthlyInstalment, currencyCode }: Appraisal): RuleItem[] {
  const money = (amount: string) => formatMoney(amount, currencyCode);
  const taken = sumAmounts([
    figures.deductions,
    figures.otherInstalments,
    figures.loanInstalments,
    monthlyInstalment,
  ]);
  return [
    { label: 'Income each month', value: figures.income ? money(figures.income) : 'Not stated' },
    { label: 'Taken off the pay', value: money(figures.deductions) },
    { label: 'Loans elsewhere, each month', value: money(figures.otherInstalments) },
    { label: 'Other loans here, each month', value: money(figures.loanInstalments) },
    { label: 'This loan, each month', value: money(monthlyInstalment) },
    ...(figures.income === null
      ? []
      : [{ label: 'Left to live on', value: money(subtractAmounts(figures.income, taken)) }]),
    { label: 'Deposits', value: money(figures.deposits) },
  ];
}
