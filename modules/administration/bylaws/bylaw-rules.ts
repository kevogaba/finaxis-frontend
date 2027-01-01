import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  OBLIGATION_TYPES,
  type BylawLimitBreach,
  type BylawParameters,
  type BylawStatus,
  type DIVIDEND_BASES,
  type DIVIDEND_ELIGIBILITIES,
  type EXCESS_ROUTES,
  type INTEREST_BASES,
  type INTEREST_ROUTES,
  type INTEREST_SOURCES,
  type MemberType,
  type ObligationType,
  type PAYOUT_ROUTES,
} from './bylaw-contract';

export const MEMBER_TYPE_LABELS: Record<MemberType, string> = {
  INDIVIDUAL: 'Individual',
  JOINT: 'Joint',
  GROUP: 'Group',
  CORPORATE: 'Corporate',
};

export const DIVIDEND_BASIS_LABELS: Record<(typeof DIVIDEND_BASES)[number], string> = {
  YEAR_END_BALANCE: 'Shares held at the year end',
  WEIGHTED_AVERAGE: 'Average shares over the year',
};

export const DIVIDEND_ELIGIBILITY_LABELS: Record<(typeof DIVIDEND_ELIGIBILITIES)[number], string> =
  {
    HOLDER_AT_YEAR_END: 'Members who hold shares at the year end',
    HELD_DURING_YEAR: 'Everyone who held shares during the year',
  };

export const PAYOUT_ROUTE_LABELS: Record<(typeof PAYOUT_ROUTES)[number], string> = {
  SAVINGS: "The member's savings",
  CASH: 'Cash',
  REINVEST: 'More shares',
  PAYABLE: 'Kept until the member asks',
};

export const OBLIGATION_LABELS: Record<ObligationType, string> = {
  FEE: 'Fees',
  LOAN: 'Loans',
  SHARES: 'Shares',
  DEPOSIT: 'Savings and deposits',
};

export const EXCESS_ROUTE_LABELS: Record<(typeof EXCESS_ROUTES)[number], string> = {
  PAYABLE: 'Held for the member',
  SAVINGS: "The member's savings",
};

export const INTEREST_BASIS_LABELS: Record<(typeof INTEREST_BASES)[number], string> = {
  YEAR_END_BALANCE: 'The balance at the year end',
  WEIGHTED_AVERAGE: 'The average balance over the year',
};

export const INTEREST_SOURCE_LABELS: Record<(typeof INTEREST_SOURCES)[number], string> = {
  EXPENSE: "The year's costs",
  SURPLUS: 'The surplus, once members decide how to share it',
};

export const INTEREST_ROUTE_LABELS: Record<(typeof INTEREST_ROUTES)[number], string> = {
  DEPOSITS: 'Added to their deposits',
  SAVINGS: "The member's savings",
  CASH: 'Cash',
  PAYABLE: 'Kept until the member asks',
};

/** The by-laws' names, one wording for the form, its review and a version's record. */
export const BYLAW_LABELS = {
  effectiveFrom: 'In force from',
  entranceFee: 'Entrance fee',
  exitNoticeDays: 'Exit notice',
  dormancyMonths: 'Dormant after',
  allowedMemberTypes: 'Member types',
  minimumShareCapital: 'Minimum share capital',
  shareBuildupMonths: 'Time to pay it in full',
  dividendBasis: 'Dividend worked out on',
  dividendEligibility: 'Who earns a dividend',
  dividendDeductsShareArrears: 'Dividend pays unpaid shares first',
  dividendDefaultPayoutRoute: 'Where a dividend goes',
  paysFirst: 'A payment pays first',
  paysSecond: 'A payment pays second',
  paysThird: 'A payment pays third',
  paysFourth: 'A payment pays fourth',
  excessMoneyRoute: 'Money left over',
  chequeBounceFee: 'Fee for a cheque that bounces',
  minimumMonthlyDeposit: 'Least monthly deposit',
  depositInterestBasis: 'Yearly interest worked out on',
  depositInterestSource: 'Yearly interest paid from',
  depositInterestRoute: 'Where yearly interest goes',
  withdrawalNoticeAbove: 'Notice of a withdrawal above',
  withdrawalNoticeDays: 'Days of notice',
  loanDepositMultiple: 'Loans up to how many times the deposits',
  loanMinimumNetPayPercent: 'Take-home pay that must be left',
  loanMinimumMembershipMonths: 'Membership before a loan',
  loanMinimumShareCapital: 'Shares held before a loan',
} as const;

export function memberTypeNames(types: readonly MemberType[]): string {
  return types.map((type) => MEMBER_TYPE_LABELS[type]).join(', ');
}

/** `KES 500.00`: an amount in its currency's minor units, never rounded. */
export function formatFee(fee: BylawParameters['entranceFee']): string {
  return formatAmount(trimToMinorUnit(fee.amount, fee.currency), fee.currency, 'en-GB', 'code');
}

export function plural(count: number, unit: 'day' | 'month'): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

interface BylawItem {
  label: string;
  value: string;
}

export function membershipItems(values: BylawParameters): BylawItem[] {
  return [
    { label: BYLAW_LABELS.entranceFee, value: formatFee(values.entranceFee) },
    { label: BYLAW_LABELS.exitNoticeDays, value: plural(values.exitNoticeDays, 'day') },
    { label: BYLAW_LABELS.dormancyMonths, value: plural(values.dormancyMonths, 'month') },
    { label: BYLAW_LABELS.allowedMemberTypes, value: memberTypeNames(values.allowedMemberTypes) },
  ];
}

const NOT_STATED = 'Not stated';

/** The by-laws about shares and dividends. One not stated says what the platform does without it. */
export function shareItems(values: BylawParameters): BylawItem[] {
  const { minimumShareCapital, shareBuildupMonths, dividendBasis, dividendEligibility } = values;
  const { dividendDeductsShareArrears: deducts, dividendDefaultPayoutRoute: route } = values;
  return [
    {
      label: BYLAW_LABELS.minimumShareCapital,
      value: minimumShareCapital ? formatFee(minimumShareCapital) : NOT_STATED,
    },
    {
      label: BYLAW_LABELS.shareBuildupMonths,
      value: shareBuildupMonths === null ? NOT_STATED : plural(shareBuildupMonths, 'month'),
    },
    {
      label: BYLAW_LABELS.dividendBasis,
      value: dividendBasis ? DIVIDEND_BASIS_LABELS[dividendBasis] : NOT_STATED,
    },
    {
      label: BYLAW_LABELS.dividendEligibility,
      value: dividendEligibility ? DIVIDEND_ELIGIBILITY_LABELS[dividendEligibility] : NOT_STATED,
    },
    {
      label: BYLAW_LABELS.dividendDeductsShareArrears,
      value: deducts === null ? `${NOT_STATED} (no)` : deducts ? 'Yes' : 'No',
    },
    {
      label: BYLAW_LABELS.dividendDefaultPayoutRoute,
      value: route
        ? PAYOUT_ROUTE_LABELS[route]
        : `${NOT_STATED} (${PAYOUT_ROUTE_LABELS.PAYABLE.toLowerCase()})`,
    },
  ];
}

const inOrder = (types: readonly ObligationType[]) =>
  types.map((type) => OBLIGATION_LABELS[type]).join(', ');

/** What the platform does when the by-laws state no order. */
export const DEFAULT_ORDER = inOrder(OBLIGATION_TYPES);

/** The by-laws about payments. One not stated says what the platform does without it. */
export function paymentItems(values: BylawParameters): BylawItem[] {
  const { paymentAllocationPriority: priority, excessMoneyRoute, chequeBounceFee } = values;
  return [
    {
      label: 'What a payment pays, in order',
      value: priority ? inOrder(priority) : `${NOT_STATED} (${DEFAULT_ORDER.toLowerCase()})`,
    },
    {
      label: BYLAW_LABELS.excessMoneyRoute,
      value: excessMoneyRoute
        ? EXCESS_ROUTE_LABELS[excessMoneyRoute]
        : `${NOT_STATED} (${EXCESS_ROUTE_LABELS.PAYABLE.toLowerCase()})`,
    },
    {
      label: BYLAW_LABELS.chequeBounceFee,
      value: chequeBounceFee ? formatFee(chequeBounceFee) : `${NOT_STATED} (none)`,
    },
  ];
}

/** The by-laws about deposits and savings. One not stated says what the platform does without it. */
export function depositItems(values: BylawParameters): BylawItem[] {
  const { minimumMonthlyDeposit, depositInterestBasis: basis } = values;
  const { depositInterestSource: source, depositInterestRoute: route } = values;
  const { withdrawalNoticeAbove: above, withdrawalNoticeDays: days } = values;
  return [
    {
      label: BYLAW_LABELS.minimumMonthlyDeposit,
      value: minimumMonthlyDeposit ? formatFee(minimumMonthlyDeposit) : `${NOT_STATED} (none)`,
    },
    {
      label: BYLAW_LABELS.depositInterestBasis,
      value: basis ? INTEREST_BASIS_LABELS[basis] : NOT_STATED,
    },
    {
      label: BYLAW_LABELS.depositInterestSource,
      value: source
        ? INTEREST_SOURCE_LABELS[source]
        : `${NOT_STATED} (${INTEREST_SOURCE_LABELS.EXPENSE.toLowerCase()})`,
    },
    {
      label: BYLAW_LABELS.depositInterestRoute,
      value: route
        ? INTEREST_ROUTE_LABELS[route]
        : `${NOT_STATED} (${INTEREST_ROUTE_LABELS.DEPOSITS.toLowerCase()})`,
    },
    {
      label: 'Notice of a large withdrawal',
      value:
        above && days !== null
          ? `${plural(days, 'day')}, above ${formatFee(above)}`
          : `${NOT_STATED} (none)`,
    },
  ];
}

/** The by-laws about loans. One not stated sets no rule for the whole society; a product may set its own. */
export function loanItems(values: BylawParameters): BylawItem[] {
  const { loanDepositMultiple: multiple, loanMinimumNetPayPercent: percent } = values;
  const { loanMinimumMembershipMonths: months, loanMinimumShareCapital: shares } = values;
  const noRule = `${NOT_STATED} (each product decides)`;
  return [
    {
      label: BYLAW_LABELS.loanDepositMultiple,
      value: multiple === null ? noRule : `${multiple} times`,
    },
    {
      label: BYLAW_LABELS.loanMinimumNetPayPercent,
      value: percent === null ? noRule : `${percent}%`,
    },
    {
      label: BYLAW_LABELS.loanMinimumMembershipMonths,
      value: months === null ? noRule : plural(months, 'month'),
    },
    {
      label: BYLAW_LABELS.loanMinimumShareCapital,
      value: shares ? formatFee(shares) : noRule,
    },
  ];
}

const LIMITED: ReadonlyMap<string, { label: string; unit: 'day' | 'month' }> = new Map([
  ['exit_notice_days', { label: 'Exit notice', unit: 'day' }],
  ['dormancy_months', { label: 'Dormant after', unit: 'month' }],
]);

/** `Exit notice: 90 days. The law allows at most 60 days.` A by-law not known here has no unit. */
export function describeBreach(breach: BylawLimitBreach): string {
  const known = LIMITED.get(breach.parameter);
  const count = (value: number) => (known ? plural(value, known.unit) : String(value));
  const bound = breach.limitKind === 'MAXIMUM' ? 'at most' : 'at least';
  const label = known?.label ?? humanizeEnum(breach.parameter);
  return `${label}: ${count(breach.stated)}. The law allows ${bound} ${count(breach.legalLimit)}.`;
}

export type BylawDecision = 'approve' | 'reject' | 'withdraw';

export interface BylawDecisionInput {
  status: BylawStatus;
  proposedBy: string;
  callerId: string;
  /** A value is looser than the law, so the platform refuses the approval. */
  beyondLaw: boolean;
  holder: PermissionHolder;
  /** The society's check that a second person decides; `unknown` where it can't be read, and then
   * the platform's refusal explains. On when left out. */
  secondPerson?: SwitchState;
}

/**
 * The decisions a version's record offers the caller, and why the proposer is not offered them all.
 * Only a PENDING version has any: its proposer may withdraw it, and a second person approves or
 * rejects it (ADR 0062 D6), or the proposer too once the society turned that off. One that goes beyond the law is only rejected or
 * withdrawn; the record's notice says why. The codes count tenant-wide only.
 */
export function openBylawDecisions({
  status,
  proposedBy,
  callerId,
  beyondLaw,
  holder,
  secondPerson = 'on',
}: BylawDecisionInput): {
  decisions: BylawDecision[];
  note: string | null;
} {
  if (status !== 'PENDING') return { decisions: [], note: null };
  const own = proposedBy === callerId;
  const approver = canTenantWide(holder, 'bylaw.approve');
  const decides = approver && (!own || secondPerson !== 'on');
  const withdraws = own && canTenantWide(holder, 'bylaw.propose');
  return {
    decisions: [
      ...(decides && !beyondLaw ? (['approve'] as const) : []),
      ...(decides ? (['reject'] as const) : []),
      ...(withdraws ? (['withdraw'] as const) : []),
    ],
    note:
      own && !decides && (withdraws || approver)
        ? 'You proposed these by-laws, so someone else must decide them.'
        : null,
  };
}
