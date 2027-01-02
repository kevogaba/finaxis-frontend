import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { formatAmount, trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { RuleItem } from '@/lib/rule-changes';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import type {
  Basis,
  Charge,
  ChargeRole,
  Component,
  DayCount,
  Frequency,
  LateInterest,
  LoanProduct,
  LoanRules,
  LoanVersion,
  Method,
  PenaltyBase,
  Prepayment,
  RouteStage,
  RuleType,
  SecurityKind,
  Timing,
} from './loan-product-contract';

export const PRODUCTS_PATH = '/loans/products';
export const NEW_PRODUCT_PATH = `${PRODUCTS_PATH}/new`;
export const productPath = (productId: string) => `${PRODUCTS_PATH}/${productId}`;
export const versionsPath = (productId: string) => `${productPath(productId)}/versions`;
export const newRulesPath = (productId: string) => `${productPath(productId)}/rules/new`;
export const rulesPath = (productId: string, versionId: string) =>
  `${productPath(productId)}/rules/${versionId}`;

export const METHOD_LABELS: Record<Method, string> = {
  REDUCING_ANNUITY: 'On what is still owed, in equal instalments',
  REDUCING_EQUAL_PRINCIPAL: 'On what is still owed, in equal parts of the loan',
  FLAT: 'On the whole amount lent, all the way (flat)',
  BULLET: 'On what is owed, and the loan is paid back at the end',
};
export const LATE_LABELS: Record<LateInterest, string> = {
  ACTUAL_BALANCE: 'Interest is on what is really owed',
  AS_SCHEDULED: 'Interest stays as planned',
};
export const DAY_COUNT_LABELS: Record<DayCount, string> = {
  ACTUAL_365: 'Real days, 365 a year',
  ACTUAL_360: 'Real days, 360 a year',
  ACTUAL_ACTUAL: 'Real days, 365 or 366 a year',
  THIRTY_360: 'Months of 30 days, 360 a year',
};
export const FREQUENCY_LABELS: Record<Frequency, string> = {
  WEEKLY: 'Every week',
  FORTNIGHTLY: 'Every two weeks',
  MONTHLY: 'Every month',
  QUARTERLY: 'Every three months',
};
const COMPONENT_LABELS: Record<Component, string> = {
  PENALTY: 'penalties',
  FEE: 'fees',
  INTEREST: 'interest',
  PRINCIPAL: 'the loan itself',
};
export const PREPAYMENT_LABELS: Record<Prepayment, string> = {
  REDUCE_TERM: 'Same instalment, ends sooner',
  REDUCE_INSTALMENT: 'Same end, smaller instalments',
};
export const CHECK_LABELS: Record<RuleType, string> = {
  DEPOSIT_MULTIPLE: 'Member deposits held',
  NET_PAY: 'Take-home pay left',
  TENURE: 'Time as a member',
  SHARES: 'Shares held',
  EXISTING_LOANS: 'Loans already running',
};
export const SECURITY_LABELS: Record<SecurityKind, string> = {
  DEPOSITS: "The member's own deposits",
  GUARANTORS: 'Guarantors',
  COLLATERAL: 'Property',
};
export const STAGE_LABELS: Record<RouteStage, string> = {
  EMPLOYER_CONFIRMATION: 'the employer confirms',
  SECURITY_CONFIRMATION: 'the security is checked',
  APPRAISAL: 'the loan is appraised',
};
export const TIMING_LABELS: Record<Timing, string> = {
  DEDUCTED: 'Kept back from the payout',
  CAPITALISED: 'Added to the loan',
  PERIODIC: 'With every instalment',
  AT_PAYOFF: 'When the loan is cleared early',
};
export const ROLE_LABELS: Record<ChargeRole, string> = {
  FEES: 'Income of the institution',
  INSURANCE_PAYABLE: 'Owed to an insurer',
};
export const BASIS_LABELS: Record<Basis, string> = {
  PERCENT: 'A percentage',
  FLAT: 'A fixed amount',
};
export const PENALTY_BASE_LABELS: Record<PenaltyBase, string> = {
  INSTALMENT: 'of the late instalment',
  PRINCIPAL: 'of the loan still owed',
};

/** Finaxis can't record guarantors or property yet, so such an application stops before it is
 * decided. */
export const UNCONFIRMED = ['GUARANTORS', 'COLLATERAL'] as const;
export const waitsForSecurity = ({ security }: Pick<LoanRules, 'security'>): boolean =>
  security.some(({ kind }) => UNCONFIRMED.some((unconfirmed) => unconfirmed === kind));
export const SECURITY_NOTE =
  "Guarantors and property can't be confirmed in Finaxis yet. Members can apply, and the application then waits at that step and can't be approved.";

/** A choice's options, in the order the platform lists them. */
export const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

export const formatMoney = (amount: string, currencyCode: string): string =>
  formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');
export const percent = (rate: string) => `${trimTrailingZeros(rate)}%`;
const counted = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const amountSummary = (rules: LoanRules, currencyCode: string) =>
  `${formatMoney(rules.amountMin, currencyCode)} to ${formatMoney(rules.amountMax, currencyCode)}`;

/** The most instalments a loan has, e.g. `48, every month`. That isn't how long it runs: the first
 * instalment may wait longer than one period. */
export const mostInstalments = ({ instalmentsMax, frequency }: LoanRules) =>
  `${instalmentsMax}, ${FREQUENCY_LABELS[frequency].toLowerCase()}`;

export function amountItems(rules: LoanRules, currencyCode: string): RuleItem[] {
  return [
    { label: 'Amount', value: amountSummary(rules, currencyCode) },
    { label: 'Interest a year', value: percent(rules.annualRate) },
    { label: 'Worked out', value: METHOD_LABELS[rules.method] },
    { label: 'When a payment is late', value: LATE_LABELS[rules.lateInterest] },
    { label: 'Days counted', value: DAY_COUNT_LABELS[rules.dayCount] },
  ];
}

export function repayItems(rules: LoanRules, currencyCode: string): RuleItem[] {
  const { instalmentsMin: least, instalmentsMax: most, principalGrace, interestGrace } = rules;
  return [
    { label: 'Paid back', value: FREQUENCY_LABELS[rules.frequency] },
    {
      label: 'Instalments',
      value: least === most ? String(least) : `${least} to ${most}`,
    },
    ...(rules.dueDay === null
      ? []
      : [{ label: 'Due on', value: `Day ${rules.dueDay} of the month` }]),
    {
      label: 'Time before the first instalment',
      value:
        rules.firstInstalmentDays === 0
          ? 'No minimum'
          : `At least ${counted(rules.firstInstalmentDays, 'day')}`,
    },
    {
      label: 'Instalments rounded to',
      value: formatMoney(rules.roundingStep, currencyCode),
    },
    ...(principalGrace > 0
      ? [
          {
            label: 'Before the loan itself is paid back',
            value: counted(principalGrace, 'instalment'),
          },
        ]
      : []),
    ...(interestGrace > 0
      ? [{ label: 'Before interest is paid', value: counted(interestGrace, 'instalment') }]
      : []),
    { label: 'A payment covers', value: capital(orderLabel(rules.allocationOrder)) },
    { label: 'Repaying early', value: PREPAYMENT_LABELS[rules.prepayment] },
    { label: 'Topping up', value: rules.topUpAllowed ? 'Allowed' : 'Not allowed' },
    { label: 'Paying out in parts', value: rules.tranchesAllowed ? 'Allowed' : 'Not allowed' },
  ];
}

export const orderLabel = (order: readonly Component[]) =>
  order.map((component) => COMPONENT_LABELS[component]).join(', then ');

function checkValue(type: RuleType, limit: string, currencyCode: string): string {
  const plain = trimTrailingZeros(limit);
  switch (type) {
    case 'DEPOSIT_MULTIPLE':
      return `Loans up to ${plain} times the deposits`;
    case 'NET_PAY':
      return `At least ${plain}% of net pay after the instalment`;
    case 'TENURE':
      return `At least ${counted(Number(plain), 'month')}`;
    case 'SHARES':
      return `At least ${formatMoney(limit, currencyCode)}`;
    case 'EXISTING_LOANS':
      return `At most ${plain}`;
  }
}

/** What a member needs to qualify. */
export function checkItems(rules: LoanRules, currencyCode: string): RuleItem[] {
  return [
    ...rules.checks.map(({ type, limit }) => ({
      label: CHECK_LABELS[type],
      value: checkValue(type, limit, currencyCode),
    })),
    ...(rules.newMemberMonths === null
      ? []
      : [
          {
            label: 'Counts as a new member',
            value: `For ${counted(rules.newMemberMonths, 'month')}`,
          },
        ]),
  ];
}

/** Each charge in one line, e.g. `1% of the loan, at least KES 500.00. Kept back from the payout`. */
export function chargeValue(charge: Omit<Charge, 'code' | 'name'>, currencyCode: string): string {
  const { basis, value, minimum, maximum, timing, role } = charge;
  const size =
    basis === 'FLAT' ? formatMoney(value, currencyCode) : `${percent(value)} of the loan`;
  return [
    size,
    ...(minimum === null ? [] : [`at least ${formatMoney(minimum, currencyCode)}`]),
    ...(maximum === null ? [] : [`at most ${formatMoney(maximum, currencyCode)}`]),
  ]
    .join(', ')
    .concat(`. ${TIMING_LABELS[timing]}`)
    .concat(role === 'INSURANCE_PAYABLE' ? '. Paid to an insurer' : '');
}

export function penaltyValue(
  { penalty }: Pick<LoanRules, 'penalty'>,
  currencyCode: string,
): string {
  if (penalty === null) return 'None';
  const size =
    penalty.basis === 'FLAT'
      ? formatMoney(penalty.value, currencyCode)
      : `${percent(penalty.value)} ${PENALTY_BASE_LABELS[penalty.base ?? 'INSTALMENT']}`;
  return [
    size,
    penalty.monthly ? 'every month it stays late' : 'once',
    ...(penalty.graceDays > 0 ? [`after ${counted(penalty.graceDays, 'day')}`] : []),
    ...(penalty.maximum === null
      ? []
      : [`at most ${formatMoney(penalty.maximum, currencyCode)} for an instalment`]),
  ].join(', ');
}

export function securityItems(rules: LoanRules, currencyCode: string): RuleItem[] {
  return [
    ...rules.security.map(({ kind, coverPercent }) => ({
      label: SECURITY_LABELS[kind],
      value: `Cover ${percent(coverPercent)} of the loan`,
    })),
    ...rules.charges.map((charge) => ({
      // Two charges may share a name, never a code.
      label: `${charge.name} (${charge.code})`,
      value: chargeValue(charge, currencyCode),
    })),
    { label: 'Penalty for a late instalment', value: penaltyValue(rules, currencyCode) },
  ];
}

export interface Names {
  mappingSet: string;
  policy: string;
}
export function officeItems(rules: LoanRules, names: Names): RuleItem[] {
  return [
    {
      label: 'Before it is decided',
      value: capital(rules.route.map((stage) => STAGE_LABELS[stage]).join(', then ')),
    },
    { label: 'Decided by', value: names.policy },
    { label: 'An offer stands for', value: counted(rules.offerDays, 'day') },
    { label: 'Accepted with', value: 'A signed agreement' },
    ...(rules.authorityReference === null
      ? []
      : [{ label: "Regulator's approval", value: rules.authorityReference }]),
    { label: 'Accounts used in the books', value: names.mappingSet },
  ];
}

/** Every rule in one wording. */
export const ruleItems = (rules: LoanRules, currencyCode: string, names: Names): RuleItem[] => [
  ...amountItems(rules, currencyCode),
  ...repayItems(rules, currencyCode),
  ...checkItems(rules, currencyCode),
  ...securityItems(rules, currencyCode),
  ...officeItems(rules, names),
];

export interface CurrentRules {
  /** What applies today. */
  inForce: LoanVersion | null;
  /** The next to start, of the approved ones that start on a later day. */
  next: LoanVersion | null;
  /** The last approved version, which a new one follows. */
  approved: LoanVersion | null;
  pending: LoanVersion | null;
}

const startOf = ({ effectiveFrom }: LoanVersion) => fromWireDate(effectiveFrom);

/** Which of the product's versions matter now. The platform says which one is in force: it is already
 * superseded once a later one is approved, until that one starts. So is a version that has not
 * started yet, when another was approved to follow it. */
export function currentRules(
  { inForceId }: Pick<LoanProduct, 'inForceId'>,
  versions: readonly LoanVersion[],
): CurrentRules {
  const inForce = versions.find(({ id }) => id === inForceId) ?? null;
  const [next = null] = versions
    .filter(({ status }) => status === 'APPROVED' || status === 'SUPERSEDED')
    .filter((version) => inForce === null || startOf(version) > startOf(inForce))
    .sort((one, other) => startOf(one).localeCompare(startOf(other)));
  return {
    approved: versions.find(({ status }) => status === 'APPROVED') ?? null,
    inForce,
    next,
    pending: versions.find(({ status }) => status === 'PENDING') ?? null,
  };
}

export const viewsProducts = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'loan_product.view');
export const proposesProducts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['loan_product.propose']));
const decidesProducts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['loan_product.approve']));

/** What this person can do to a version now, and why its proposer can't do it all. */
export const rulesActs = (
  version: Pick<LoanVersion, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ProposalActs =>
  version.status === 'PENDING'
    ? proposalActs({
        proposedBy: version.proposedBy,
        callerId,
        decides: decidesProducts(holder),
        proposes: proposesProducts(holder),
        secondPerson,
        subject: 'this version',
      })
    : { acts: [] };

/** Said wherever rules are approved: a loan keeps the rules it was offered under (ADR 0069 N1). */
export const RUNNING_KEEP = "Running loans and offers already made keep today's rules.";
