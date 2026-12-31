import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { StatusTone } from '@/components/data-display/status-chip';
import { isPositiveAmount } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import {
  isMaker,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';
import type { BylawParameters } from '@/modules/administration/bylaws/bylaw-contract';
import {
  INTEREST_BASIS_LABELS,
  INTEREST_ROUTE_LABELS,
  INTEREST_SOURCE_LABELS,
} from '@/modules/administration/bylaws/bylaw-rules';
import { proposalActs } from '@/modules/payments/proposal-acts';
import { familyInfo } from '../families';
import { formatMoney, percent } from '../products/deposit-product-rules';
import type {
  Declaration,
  DeclarationShare,
  DeclarationStatus,
  DeclarationTotals,
} from './interest-contract';

export const INTEREST_PATH = '/deposits/interest';
export const LEAVING_RATES_PATH = `${INTEREST_PATH}/leaving-rates`;
export const DECLARE_PATH = `${INTEREST_PATH}/new`;
export const PROPOSE_RATE_PATH = `${LEAVING_RATES_PATH}/new`;
export const declarationPath = (id: string) => `${INTEREST_PATH}/${id}`;
export const sharesPath = (id: string) => `${declarationPath(id)}/members`;
export const minutePath = (id: string) => `${declarationPath(id)}/minute`;

export const INTEREST_PREPARE = 'bosa_interest.prepare';
export const INTEREST_APPROVE = 'bosa_interest.approve';

/** A declaration is of the whole society, so every route is checked tenant-wide. */
export const viewsInterest = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, familyInfo('bosa').accountView);
export const preparesInterest = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([INTEREST_PREPARE]));
const approvesInterest = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([INTEREST_APPROVE]));

const STATUS: Record<DeclarationStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Being worked out', tone: 'info' },
  PENDING: { label: 'Pending approval', tone: 'warning' },
  APPROVED: { label: 'Being recorded', tone: 'info' },
  POSTED: { label: 'Not paid yet', tone: 'warning' },
  PAYING: { label: 'Partly paid', tone: 'warning' },
  PAID: { label: 'Paid', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  WITHDRAWN: { label: 'Taken back', tone: 'default' },
  REVERSED: { label: 'Undone', tone: 'default' },
};

/** The same status means less for a rate for people who leave: nothing is recorded or paid. */
export const declarationStatus = ({ kind, status }: Pick<Declaration, 'kind' | 'status'>) =>
  kind === 'INTERIM' && status === 'APPROVED'
    ? { label: 'Approved', tone: 'success' as const }
    : STATUS[status];

const LEAVING_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;

/** The statuses a list can be narrowed to, each with its words. */
export const statusOptions = (kind: Declaration['kind']) =>
  (kind === 'INTERIM' ? LEAVING_STATUSES : (Object.keys(STATUS) as DeclarationStatus[])).map(
    (value) => ({ value, label: declarationStatus({ kind, status: value }).label }),
  );

/** `2026` for a calendar year, both ends for any other. */
export function yearText({ yearStart, yearEnd }: Pick<Declaration, 'yearStart' | 'yearEnd'>) {
  if (yearStart === null || yearEnd === null) return '';
  const [day, month, year] = yearEnd.split('-');
  if (day === '31' && month === '12' && yearStart === `01-01-${String(year)}`) return String(year);
  return `${formatBusinessDate(yearStart, 'short')} to ${formatBusinessDate(yearEnd, 'short')}`;
}

/** What it is, as the record's heading says it. */
export const declarationTitle = (declaration: Declaration, product: string): string =>
  declaration.kind === 'INTERIM'
    ? `${product}, rate for people who leave`
    : `${product}, ${yearText(declaration)}`;

export const rateText = ({
  kind,
  ratePercent,
  effectiveFrom,
}: Pick<Declaration, 'kind' | 'ratePercent' | 'effectiveFrom'>): string =>
  kind === 'INTERIM' && effectiveFrom !== null
    ? `${percent(ratePercent)} a year from ${formatBusinessDate(effectiveFrom, 'short')}`
    : `${percent(ratePercent)} for the year`;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** How the by-laws in force work it out, before a year is chosen. */
export function bylawsNote(
  bylaws: Pick<BylawParameters, 'depositInterestBasis' | 'depositInterestSource'> | null,
): string {
  const decide = 'The by-laws that were in force on the last day of the year decide.';
  if (bylaws === null) {
    return `${decide} They say how the interest is worked out and what it is paid from.`;
  }
  const { depositInterestBasis: basis, depositInterestSource: source } = bylaws;
  if (basis === null) {
    return `${decide} Today’s don’t say how the interest is worked out, so it can’t be declared for a year that ends under them.`;
  }
  return `${decide} Under today’s it is worked out on ${lowerFirst(INTEREST_BASIS_LABELS[basis])} and paid from ${lowerFirst(INTEREST_SOURCE_LABELS[source ?? 'EXPENSE'])}.`;
}

/** Whether the platform still works on it, so the page should be read again shortly. */
export const isWorking = ({ kind, status }: Pick<Declaration, 'kind' | 'status'>): boolean =>
  kind === 'YEAR' && (status === 'DRAFT' || status === 'APPROVED');

/** Whether the minute may still be attached or changed: until the first member is paid. */
export const takesMinute = ({ kind, status }: Pick<Declaration, 'kind' | 'status'>): boolean =>
  kind === 'YEAR' && ['DRAFT', 'PENDING', 'APPROVED', 'POSTED'].includes(status);

export interface PaymentStep {
  id: 'recorded' | 'minute' | 'paid';
  label: string;
  done: boolean;
  detail: string;
}

/** What stands between an approved declaration and the members' money. */
export function paymentSteps(
  { status, minuteAttached }: Pick<Declaration, 'status' | 'minuteAttached'>,
  totals: DeclarationTotals | null,
): PaymentStep[] {
  const recorded = ['POSTED', 'PAYING', 'PAID'].includes(status);
  const owed =
    totals && isPositiveAmount(totals.owed) ? formatMoney(totals.owed, totals.currencyCode) : null;
  return [
    {
      id: 'recorded',
      label: 'Interest recorded in the books',
      done: recorded,
      detail: recorded
        ? 'The SACCO owes it to its members.'
        : 'Being recorded now. This page updates by itself.',
    },
    {
      id: 'minute',
      label: 'Minute of the general meeting',
      done: minuteAttached,
      detail: minuteAttached
        ? 'A file is attached.'
        : 'It shows that the members agreed to the rate. A PDF or picture of up to 5 MB.',
    },
    {
      id: 'paid',
      label: 'Members paid',
      done: status === 'PAID',
      detail:
        status === 'PAID'
          ? 'Everybody has their interest.'
          : status === 'PAYING' && owed !== null
            ? `${owed} is still owed. The Members tab shows to whom.`
            : 'Each member is paid the way they chose, or as the by-laws say.',
    },
  ];
}

export type InterestAct = 'approve' | 'reject' | 'withdraw' | 'pay' | 'minute' | 'reverse';

interface Caller {
  userId: string;
  holder: PermissionHolder;
}

const NO_TAX =
  "The regulatory pack doesn't state the tax on interest yet, so nobody can be paid. Ask your platform administrator to add it.";

const NO_NET =
  "The regulatory pack doesn't state the tax on interest yet, so what members get isn't known and this can't be approved. Ask your platform administrator to add it.";

function pendingActs(
  declaration: Declaration,
  totals: DeclarationTotals | null,
  { userId, holder }: Caller,
  secondPerson: SwitchState,
): { acts: InterestAct[]; note?: string } {
  const { acts, note } = proposalActs({
    proposedBy: declaration.declaredBy,
    callerId: userId,
    decides: approvesInterest(holder),
    proposes: preparesInterest(holder),
    secondPerson,
    subject: declaration.kind === 'INTERIM' ? 'this rate' : 'this interest',
  });
  // Nobody approves a year's interest without having seen the tax and what members get.
  const seen = totals !== null && totals.tax !== null && totals.net !== null;
  if (declaration.kind === 'YEAR' && !seen && acts.includes('approve')) {
    return {
      acts: acts.filter((act) => act !== 'approve'),
      note:
        totals === null ? "The totals couldn't be read. Reload the page to approve this." : NO_NET,
    };
  }
  return {
    acts,
    note:
      note ??
      (declaration.kind === 'YEAR' && acts.includes('approve')
        ? "Approving records what the SACCO owes. Nobody is paid until the general meeting's minute is attached."
        : undefined),
  };
}

function recordedActs(
  declaration: Declaration,
  totals: DeclarationTotals | null,
  { userId, holder }: Caller,
  secondPerson: SwitchState,
): { acts: InterestAct[]; note?: string } {
  const { status, declaredBy, decidedBy, minuteAttached } = declaration;
  if (!approvesInterest(holder) || totals === null) return { acts: [] };
  const owed = isPositiveAmount(totals.owed);
  const pays = owed && minuteAttached && totals.taxPercent !== null;
  // The ledger refuses whoever recorded it; the declarer too while a second person is asked for.
  const undoes =
    status === 'POSTED' &&
    canAllTenantWide(holder, withViews(['journal.reverse'])) &&
    !isMaker([decidedBy], userId) &&
    makerGate({ makerIds: [declaredBy], callerId: userId, switchState: secondPerson }) !==
      'blocked';
  return {
    acts: [...(pays ? (['pay'] as const) : []), ...(undoes ? (['reverse'] as const) : [])],
    note: owed && totals.taxPercent === null ? NO_TAX : undefined,
  };
}

/** What this person can do with a declaration now, and why they can't do more. */
export function interestActs(
  declaration: Declaration,
  totals: DeclarationTotals | null,
  caller: Caller,
  secondPerson: SwitchState,
): { acts: InterestAct[]; note?: string } {
  const { status, kind, declaredBy } = declaration;
  const minute: InterestAct[] =
    takesMinute(declaration) && preparesInterest(caller.holder) ? ['minute'] : [];
  const withMinute = ({ acts, note }: { acts: InterestAct[]; note?: string }) => ({
    acts: [...acts, ...minute],
    note,
  });
  if (status === 'PENDING') {
    return withMinute(pendingActs(declaration, totals, caller, secondPerson));
  }
  if (status === 'POSTED' || status === 'PAYING') {
    return withMinute(recordedActs(declaration, totals, caller, secondPerson));
  }
  if (status === 'DRAFT') {
    const mine = isMaker([declaredBy], caller.userId) && preparesInterest(caller.holder);
    return {
      acts: [...(mine ? (['withdraw'] as const) : []), ...minute],
      note: "Every member's share is being worked out. This page updates by itself.",
    };
  }
  if (status === 'APPROVED' && kind === 'YEAR') {
    return {
      acts: minute,
      note: 'It is being recorded for every member. This page updates by itself.',
    };
  }
  return { acts: [] };
}

const accounts = (count: number) =>
  `${new Intl.NumberFormat('en-GB').format(count)} ${count === 1 ? 'account' : 'accounts'}`;

/** What approving a year does, with what it costs in it. */
export function approvalEffect({ gross, accounts: count, currencyCode }: DeclarationTotals) {
  return `This records ${formatMoney(gross, currencyCode)} as owed to members on ${accounts(count)}. Nobody is paid yet, and it can be undone until payment starts.`;
}

/** What paying does. */
export const paymentEffect = (
  { owed, currencyCode }: DeclarationTotals,
  status: DeclarationStatus,
): string =>
  status === 'PAYING'
    ? `This tries again to pay ${formatMoney(owed, currencyCode)} that is still owed. Nobody is paid twice.`
    : `This pays ${formatMoney(owed, currencyCode)}, less the tax, each member the way they chose or as the by-laws say. Once the first member is paid, it can't be undone.`;

/** Where a member's share went, or that it still waits. */
export const shareStatus = (
  { paidOn, paidRoute }: Pick<DeclarationShare, 'paidOn' | 'paidRoute'>,
  status: DeclarationStatus,
): { label: string; tone: StatusTone; route: string } => {
  const route = paidRoute === null ? '—' : INTEREST_ROUTE_LABELS[paidRoute];
  if (status === 'REVERSED') return { label: 'Undone', tone: 'default', route: '—' };
  if (paidOn !== null) return { label: 'Paid', tone: 'success', route };
  return ['POSTED', 'PAYING'].includes(status)
    ? { label: 'Still owed', tone: 'warning', route }
    : { label: 'Not owed yet', tone: 'default', route };
};
