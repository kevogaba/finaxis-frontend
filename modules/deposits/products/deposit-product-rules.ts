import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import {
  compareAmounts,
  formatAmount,
  isPositiveAmount,
  trimToMinorUnit,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import { familyInfo, type DepositFamily } from '../families';
import type {
  DayCount,
  InterestPayment,
  ProductRules,
  ProductType,
  SavingsRules,
  TierMethod,
} from './deposit-product-contract';

const productsBase = (family: DepositFamily) => `/deposits/products/${familyInfo(family).slug}`;
export const newProductPath = (family: DepositFamily) => `${productsBase(family)}/new`;
export const productPath = (family: DepositFamily, productId: string) =>
  `${productsBase(family)}/${productId}`;
export const versionsPath = (family: DepositFamily, productId: string) =>
  `${productPath(family, productId)}/versions`;
/** Savings earn every day; member deposits have their yearly interest. */
export const dailyInterestPath = (productId: string) =>
  `${productPath('savings', productId)}/daily-interest`;
export const newRulesPath = (family: DepositFamily, productId: string) =>
  `${productPath(family, productId)}/rules/new`;
export const rulesPath = (family: DepositFamily, productId: string, versionId: string) =>
  `${productPath(family, productId)}/rules/${versionId}`;

export const TYPE_LABELS: Record<ProductType, string> = {
  MEMBER_DEPOSIT: 'Member deposits',
  ORDINARY: 'Ordinary savings',
  TARGET: 'Target savings',
  CHILDREN: "Children's savings",
  HOLIDAY: 'Holiday savings',
  FIXED: 'Fixed deposit',
  CALL: 'Call deposit',
};

export const DAY_COUNT_LABELS: Record<DayCount, string> = {
  ACTUAL_365: '365 days a year',
  ACTUAL_360: '360 days a year',
  ACTUAL_ACTUAL: 'The real days of the year (365 or 366)',
};

export const PAYMENT_LABELS: Record<InterestPayment, string> = {
  NONE: 'No interest',
  MONTHLY: 'Every month',
  QUARTERLY: 'Every three months',
  YEARLY: 'Every year',
  AT_MATURITY: 'When the deposit ends',
};

export const METHOD_LABELS: Record<TierMethod, string> = {
  WHOLE: 'The whole balance',
  SLICE: 'Only the part above that step',
};

export const NEVER_WITHDRAWN =
  "Member deposits can't be taken out. They are paid back when the member leaves, or used to pay a loan.";
export const DECLARED_YEARLY = 'Declared each year';

export const MONTH_NAMES = [
  ...['January', 'February', 'March', 'April', 'May', 'June', 'July'],
  ...['August', 'September', 'October', 'November', 'December'],
];
const monthName = (month: number) => MONTH_NAMES[month - 1] ?? String(month);

/** A fixed or call deposit holds one amount until it ends, so it has no rules for coming and going. */
export const isTerm = (type: ProductType): boolean => type === 'FIXED' || type === 'CALL';

export const formatMoney = (amount: string, currencyCode: string): string =>
  formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');
export const percent = (rate: string) => `${trimTrailingZeros(rate)}%`;
const months = (count: number) => (count === 1 ? '1 month' : `${count} months`);

/** The rates in a few words for a list, e.g. `2% to 4%, by balance`. */
export function ratesSummary({ savings }: Pick<ProductRules, 'savings'>, type: ProductType) {
  if (savings === null) return DECLARED_YEARLY;
  const rates = savings.rateTiers.map(({ rate }) => rate).sort(compareAmounts);
  const [lowest, highest] = [rates.at(0), rates.at(-1)];
  if (lowest === undefined || highest === undefined) return PAYMENT_LABELS.NONE;
  if (rates.length === 1) return percent(lowest);
  return `${percent(lowest)} to ${percent(highest)}, by ${isTerm(type) ? 'amount' : 'balance'}`;
}

/** Each step of the rates: the balances it is for, and its rate a year. */
export function rateRows(
  tiers: SavingsRules['rateTiers'],
  currencyCode: string,
): { balance: string; rate: string }[] {
  return tiers.map(({ from, rate }, index) => {
    const next = tiers[index + 1];
    const start = formatMoney(from, currencyCode);
    return {
      balance:
        next === undefined
          ? index === 0
            ? 'Any balance'
            : `${start} and above`
          : `${start} to below ${formatMoney(next.from, currencyCode)}`,
      rate: percent(rate),
    };
  });
}

export interface RuleItem {
  label: string;
  value: string;
}
/** What the wording below needs, which a proposal not sent yet has too. */
export type RulesView = Pick<
  ProductRules,
  'dayCount' | 'minimumInterestBalance' | 'currencyCode' | 'mappingSetId' | 'savings'
>;

const amountOr = (amount: string | null | undefined, currencyCode: string, none: string) =>
  amount && isPositiveAmount(amount) ? formatMoney(amount, currencyCode) : none;

/** How interest is worked out and paid, the rates apart. */
export function interestItems(rules: RulesView): RuleItem[] {
  const { savings, currencyCode } = rules;
  const counted = [
    { label: 'Counted over', value: DAY_COUNT_LABELS[rules.dayCount] },
    {
      label: 'Lowest balance that earns',
      value: amountOr(rules.minimumInterestBalance, currencyCode, 'Any balance'),
    },
  ];
  if (savings === null) return [{ label: 'Interest', value: DECLARED_YEARLY }, ...counted];
  if (savings.interestPayment === 'NONE') return [{ label: 'Paid', value: PAYMENT_LABELS.NONE }];
  return [
    { label: 'Paid', value: PAYMENT_LABELS[savings.interestPayment] },
    ...counted,
    ...(savings.rateTiers.length > 1 && savings.tierMethod !== null
      ? [{ label: 'A higher rate applies to', value: METHOD_LABELS[savings.tierMethod] }]
      : []),
  ];
}

/** What a member can do with the money, and what it costs them. */
export function accessItems({ savings, currencyCode }: RulesView, type: ProductType): RuleItem[] {
  if (savings === null) return [];
  if (isTerm(type)) {
    const { termMonthsMin: least, termMonthsMax: most, callNoticeDays: notice } = savings;
    return [
      ...(least !== null && most !== null
        ? [
            {
              label: 'How long it runs',
              value: least === most ? months(least) : `${least} to ${months(most)}`,
            },
          ]
        : []),
      ...(notice !== null
        ? [{ label: 'Notice before it is paid', value: notice === 1 ? '1 day' : `${notice} days` }]
        : []),
      {
        label: 'Interest kept when ended early',
        value: percent(savings.earlyInterestPercent ?? '0'),
      },
    ];
  }
  const { withdrawalsFrom, withdrawalsTo, withdrawalLimitCount, dormancyMonths } = savings;
  const charge = (amount: string | null | undefined) => amountOr(amount, currencyCode, 'No charge');
  return [
    {
      label: 'Must stay in the account',
      value: amountOr(savings.minimumBalance, currencyCode, 'Nothing'),
    },
    {
      label: 'Withdrawals a month',
      value: withdrawalLimitCount === null ? 'No limit' : `At most ${withdrawalLimitCount}`,
    },
    ...(type === 'HOLIDAY'
      ? [
          {
            label: 'Can be taken out',
            value:
              withdrawalsFrom === null || withdrawalsTo === null
                ? 'All year'
                : withdrawalsFrom === withdrawalsTo
                  ? `In ${monthName(withdrawalsFrom)}`
                  : `${monthName(withdrawalsFrom)} to ${monthName(withdrawalsTo)}`,
          },
        ]
      : []),
    { label: 'Charge for each withdrawal', value: charge(savings.charges?.withdrawal) },
    { label: 'Charge each month', value: charge(savings.charges?.monthly) },
    {
      label: 'Charge for a month below the least',
      value: charge(savings.charges?.belowMinimum),
    },
    ...(dormancyMonths === null
      ? []
      : [{ label: 'Goes dormant after', value: `${months(dormancyMonths)} without use` }]),
  ];
}

export const setItem = (mappingSetName: string): RuleItem => ({
  label: 'Accounts used in the books',
  value: mappingSetName,
});

/** Every rule in one wording, the rates in one line. */
export function ruleItems(rules: RulesView, type: ProductType, mappingSetName: string): RuleItem[] {
  const rates = rateRows(rules.savings?.rateTiers ?? [], rules.currencyCode);
  return [
    ...(rates.length > 0
      ? [
          {
            label: 'Interest a year',
            value: rates
              .map(({ balance, rate }) => (rates.length === 1 ? rate : `${rate}: ${balance}`))
              .join('; '),
          },
        ]
      : []),
    ...interestItems(rules),
    ...accessItems(rules, type),
    setItem(mappingSetName),
  ];
}

export interface RuleChange {
  label: string;
  before: string;
  after: string;
}

/** What approving `proposed` changes in `current`, and what it leaves as it is. A rule that only one
 * of them has shows a dash on the other side. */
export function compareRules(
  current: RulesView,
  proposed: RulesView,
  type: ProductType,
  mappingSetName: (id: string) => string,
): { changes: RuleChange[]; same: RuleItem[] } {
  const before = ruleItems(current, type, mappingSetName(current.mappingSetId));
  const after = ruleItems(proposed, type, mappingSetName(proposed.mappingSetId));
  const old = new Map(before.map(({ label, value }) => [label, value]));
  const now = new Set(after.map(({ label }) => label));
  return {
    changes: [
      ...after
        .filter(({ label, value }) => old.get(label) !== value)
        .map(({ label, value }) => ({ label, before: old.get(label) ?? '—', after: value })),
      ...before
        .filter(({ label }) => !now.has(label))
        .map(({ label, value }) => ({ label, before: value, after: '—' })),
    ],
    same: after.filter(({ label, value }) => old.get(label) === value),
  };
}

export interface CurrentRules {
  /** What applies on the day. */
  inForce: ProductRules | null;
  /** Approved, and starting on a later day. */
  next: ProductRules | null;
  /** The last approved version, which a new one follows: `next`, or else `inForce`. */
  approved: ProductRules | null;
  pending: ProductRules | null;
}

/** Which versions matter on `today` (ISO). The one in force is already superseded once a later one is
 * approved, until that one starts. */
export function currentRules(versions: readonly ProductRules[], today: string): CurrentRules {
  const approved = versions.find(({ status }) => status === 'APPROVED') ?? null;
  const started = ({ effectiveFrom }: ProductRules) => fromWireDate(effectiveFrom) <= today;
  return {
    approved,
    inForce:
      versions.find(
        (version) =>
          (version.status === 'APPROVED' || version.status === 'SUPERSEDED') &&
          started(version) &&
          (version.effectiveTo === null || fromWireDate(version.effectiveTo) >= today),
      ) ?? null,
    next: approved !== null && !started(approved) ? approved : null,
    pending: versions.find(({ status }) => status === 'PENDING') ?? null,
  };
}

export const viewsProducts = (holder: PermissionHolder, family: DepositFamily): boolean =>
  canTenantWide(holder, familyInfo(family).productView);
export const proposesProducts = (holder: PermissionHolder, family: DepositFamily): boolean =>
  canAllTenantWide(holder, withViews([familyInfo(family).productPropose]));
const decidesProducts = (holder: PermissionHolder, family: DepositFamily): boolean =>
  canAllTenantWide(holder, withViews([familyInfo(family).productApprove]));

/** What this person can do to a version now, and why its proposer can't do it all. */
export const rulesActs = (
  rules: Pick<ProductRules, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  family: DepositFamily,
  secondPerson: SwitchState,
): ProposalActs =>
  rules.status === 'PENDING'
    ? proposalActs({
        proposedBy: rules.proposedBy,
        callerId,
        decides: decidesProducts(holder, family),
        proposes: proposesProducts(holder, family),
        secondPerson,
        subject: 'this version',
      })
    : { acts: [] };

/** What is left to do while the approved rules can't be read: nobody approves a change they can't
 * see. */
export const withoutComparison = ({ acts, note }: ProposalActs): ProposalActs =>
  acts.includes('approve')
    ? {
        acts: acts.filter((act) => act !== 'approve'),
        note: "We couldn't read the rules approved now, so what changes can't be shown and this can't be approved yet. Reload the page to try again.",
      }
    : { acts, note };
