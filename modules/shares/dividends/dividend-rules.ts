import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts, isPositiveAmount, sumAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import {
  isMaker,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';
import { PAYOUT_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import { formatShareAmount } from '../products/share-product-rules';
import { DIVIDEND_APPROVE, DIVIDEND_PREPARE } from '../shares-permissions';
import type {
  Dividend,
  DividendAllocation,
  DividendStatus,
  DividendTotals,
} from './dividend-contract';

export const DIVIDENDS_PATH = '/shares/dividends';
export const dividendPath = (id: string) => `${DIVIDENDS_PATH}/${id}`;
export const ratesPath = (id: string) => `${dividendPath(id)}/rates`;
export const evidencePath = (id: string) => `${dividendPath(id)}/evidence`;

export const DIVIDEND_STATUS_LABELS: Record<DividendStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Being posted',
  POSTED: 'Posted',
  CANCELLED: 'Cancelled',
  REVERSED: 'Reversed',
};
export const DIVIDEND_STATUS_TONES: Record<DividendStatus, StatusTone> = {
  DRAFT: 'warning',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'warning',
  POSTED: 'success',
  CANCELLED: 'default',
  REVERSED: 'default',
};

export const dividendTitle = ({ source }: Pick<Dividend, 'source'>): string =>
  source === null ? 'Dividend' : `Year to ${formatBusinessDate(source.yearEndDate, 'short')}`;

export const preparesDividends = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([DIVIDEND_PREPARE]));
const approvesDividends = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([DIVIDEND_APPROVE]));

/** Whether the platform still works on it, so the page should be read again shortly. */
export const isWorking = ({ status, computing }: Pick<Dividend, 'status' | 'computing'>): boolean =>
  status === 'APPROVED' || (status === 'DRAFT' && computing);

export interface ReadinessItem {
  id: 'figures' | 'fits' | 'evidence' | 'regulator';
  label: string;
  /** `null` for what is only settled on submitting. */
  done: boolean | null;
  detail: string;
}

/** What stands before the submission of a draft, as `DividendGates` judges it. */
export function readiness(
  dividend: Pick<Dividend, 'computing' | 'totalDeclared' | 'source' | 'evidenceAttached'>,
): ReadinessItem[] {
  const { computing, totalDeclared, source, evidenceAttached } = dividend;
  const worked = !computing && totalDeclared !== null;
  const earns = worked && isPositiveAmount(totalDeclared);
  const residue = worked ? (source?.residue ?? null) : null;
  const money = (amount: string) =>
    source === null ? amount : formatShareAmount(amount.replace(/^-/, ''), source.currencyCode);
  const fits = residue !== null && compareAmounts(residue, '0') >= 0;
  return [
    {
      id: 'figures',
      label: 'Figures worked out',
      done: earns,
      detail: computing
        ? 'Being worked out now. This page updates by itself.'
        : earns
          ? 'Every account that earns has its figure.'
          : 'No share account earns anything at these rates. Change the rates.',
    },
    {
      id: 'fits',
      label: 'Fits in what was set aside',
      done: fits,
      detail:
        residue === null
          ? 'Known once the figures are worked out.'
          : fits
            ? `${money(residue)} is left over and stays in the reserve.`
            : `It comes to ${money(residue)} too much. Lower the rates.`,
    },
    {
      id: 'evidence',
      label: 'Proof of enough capital',
      done: evidenceAttached,
      detail: evidenceAttached
        ? 'A file is attached.'
        : 'A statement of the society’s capital, as a PDF or picture of up to 5 MB.',
    },
    {
      id: 'regulator',
      label: 'Regulator’s approval',
      done: null,
      detail: 'You enter its reference when you submit, where the law asks for one.',
    },
  ];
}

/** Whether a member was paid anything of a posted dividend, unpaid shares included: it is final. */
export const anythingPaid = ({ net, arrearsToShares, paidOut, stillOwed }: DividendTotals) =>
  paidOut.length > 0 ||
  (net !== null &&
    stillOwed !== null &&
    compareAmounts(sumAmounts([net, arrearsToShares ?? '0']), stillOwed.amount) !== 0);

export type DividendAct =
  | 'submit'
  | 'rates'
  | 'compute'
  | 'cancel'
  | 'withdraw'
  | 'approve'
  | 'return'
  | 'payOut'
  | 'reverse';

export interface DividendActs {
  /** In the order they are offered. */
  acts: DividendAct[];
  note?: string;
}

type PayoutRoute = NonNullable<DividendAllocation['payoutRoute']>;

interface Caller {
  userId: string;
  holder: PermissionHolder;
}

const SELF_APPROVAL =
  'You prepared or submitted this dividend. Your institution lets you approve it yourself, and records it as a high-severity event.';

function draftActs(dividend: Dividend): DividendActs {
  const missing = readiness(dividend).filter(({ done }) => done === false);
  const others: DividendAct[] = [
    'rates',
    ...(dividend.computing ? [] : (['compute'] as const)),
    'cancel',
  ];
  if (missing.length === 0) return { acts: ['submit', ...others] };
  return {
    acts: others,
    ...(dividend.computing
      ? {}
      : {
          note:
            missing.length === 1
              ? 'One thing is missing before this can be submitted.'
              : `${String(missing.length)} things are missing before this can be submitted.`,
        }),
  };
}

function pendingActs(
  dividend: Dividend,
  totals: DividendTotals | null,
  { userId, holder }: Caller,
  secondPerson: SwitchState,
): DividendActs {
  const makerIds = [dividend.createdBy, dividend.submittedBy];
  const maker = isMaker(makerIds, userId);
  const others: DividendAct[] = [
    ...(isMaker([dividend.submittedBy], userId) && preparesDividends(holder)
      ? (['withdraw'] as const)
      : []),
    ...(!maker && approvesDividends(holder) ? (['return'] as const) : []),
  ];
  const gate = makerGate({ makerIds, callerId: userId, switchState: secondPerson });
  if (gate === 'blocked') {
    return {
      acts: others,
      note: 'You prepared or submitted this dividend, so someone else must approve it.',
    };
  }
  if (!approvesDividends(holder)) return { acts: others };
  // Nobody approves a dividend without having seen what it costs.
  if (totals === null) {
    return { acts: others, note: 'The totals couldn’t be read. Reload the page to approve this.' };
  }
  if (totals.taxPercent === null) {
    return {
      acts: others,
      note: 'The regulatory pack doesn’t state the tax on dividends yet, so this can’t be approved. Ask your platform administrator to add it.',
    };
  }
  return {
    acts: ['approve', ...others],
    ...(gate === 'allowed-self-approval' ? { note: SELF_APPROVAL } : {}),
  };
}

function postedActs(
  dividend: Dividend,
  totals: DividendTotals | null,
  { userId, holder }: Caller,
  secondPerson: SwitchState,
): DividendActs {
  if (!approvesDividends(holder) || totals === null) return { acts: [] };
  const owed = (totals.stillOwed?.accounts ?? 0) > 0;
  const paid = anythingPaid(totals);
  const pays: DividendAct[] = owed ? ['payOut'] : [];
  if (paid) return { acts: pays };
  // The ledger refuses whoever posted it; the makers too while a second person is asked for.
  const refused =
    isMaker([dividend.approvedBy], userId) ||
    makerGate({
      makerIds: [dividend.createdBy, dividend.submittedBy],
      callerId: userId,
      switchState: secondPerson,
    }) === 'blocked' ||
    !canAllTenantWide(holder, withViews(['journal.reverse']));
  return {
    acts: refused ? pays : [...pays, 'reverse'],
    note: 'Once the first member is paid, this dividend can no longer be reversed.',
  };
}

/** What this person can do with a dividend now, and why they can't do more. */
export function dividendActs(
  dividend: Dividend,
  totals: DividendTotals | null,
  caller: Caller,
  secondPerson: SwitchState,
): DividendActs {
  switch (dividend.status) {
    case 'DRAFT':
      return preparesDividends(caller.holder) ? draftActs(dividend) : { acts: [] };
    case 'PENDING_APPROVAL':
      return pendingActs(dividend, totals, caller, secondPerson);
    case 'POSTED':
      return postedActs(dividend, totals, caller, secondPerson);
    case 'APPROVED':
      return {
        acts: [],
        note: 'It is being posted for every member. This page updates by itself.',
      };
    default:
      return { acts: [] };
  }
}

const accounts = (count: number) =>
  `${new Intl.NumberFormat('en-GB').format(count)} share ${count === 1 ? 'account' : 'accounts'}`;

/** What approving does, with what it costs in it. */
export function approvalEffect({ gross, tax, afterTax, currencyCode }: DividendTotals): string {
  const money = (amount: string | null) => formatShareAmount(amount ?? '0', currencyCode);
  return `This posts a dividend of ${money(gross.amount)} on ${accounts(gross.accounts)}. ${money(tax)} of it is tax and members get ${money(afterTax)}. It can be reversed until the first member is paid.`;
}

/** What is said before the money leaves. Savings and cash are in no module yet. */
export const payOutEffect = (deductsShareArrears: boolean): string =>
  `The dividend becomes shares for members who chose that${
    deductsShareArrears ? ', and pays for the shares members are behind with' : ''
  }. Everything else stays owed to the member, because savings and cash aren’t in Finaxis yet. Once the first member is paid, this dividend can’t be reversed.`;

/** `PAYABLE` is the route of an account whose unpaid shares were bought and whose rest is owed. */
export const payoutRouteLabel = (route: PayoutRoute): string =>
  route === 'PAYABLE' ? 'Unpaid shares, the rest owed' : PAYOUT_ROUTE_LABELS[route];

/** How one account's dividend was paid. */
export function paidAs({
  status,
  payoutRoute,
}: Pick<DividendAllocation, 'status' | 'payoutRoute'>) {
  if (status === 'REVERSED') return 'Reversed';
  if (payoutRoute === null) return 'Not paid yet';
  return payoutRouteLabel(payoutRoute);
}
