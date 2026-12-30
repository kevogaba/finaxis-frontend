import { withViews } from '@/auth/permission-views';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { isPositiveAmount, subtractAmounts } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalAct } from '@/modules/payments/proposal-acts';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { familyInfo } from '../families';
import type { CaseStatus, Destination, UnclaimedCase } from './unclaimed-contract';

export const UNCLAIMED_PATH = '/deposits/unclaimed';
export const casePath = (caseId: string) => `${UNCLAIMED_PATH}/${caseId}`;
export const caseMinutePath = (caseId: string) => `${casePath(caseId)}/minute`;

export const UNCLAIMED_MANAGE = 'unclaimed_asset.manage';
export const UNCLAIMED_APPROVE = 'unclaimed_asset.approve';
export const SCOPED_CASES_NOTE = 'Only savings of branches you can view are shown.';

export const CASE_LABELS: Record<CaseStatus, string> = {
  OPEN: 'Nobody told yet',
  NOTIFIED: 'Notice given',
  PENDING: 'Pending approval',
  REMITTED: 'Sent to the authority',
  RESERVED: 'In the reserve',
  RETURNED: 'Member came back',
  RESTORED: 'Given back to the member',
  RECLAIMED: 'Claimed from the authority',
};
export const CASE_TONES: Record<CaseStatus, StatusTone> = {
  OPEN: 'error',
  NOTIFIED: 'warning',
  PENDING: 'warning',
  REMITTED: 'default',
  RESERVED: 'default',
  RETURNED: 'success',
  RESTORED: 'success',
  RECLAIMED: 'success',
};
export const DESTINATION_LABELS: Record<Destination, string> = {
  AUTHORITY: 'The unclaimed money authority',
  SOCIETY_RESERVE: "The SACCO's reserve",
};
export const ASSET_LABELS: Record<UnclaimedCase['assetClass'], string> = {
  SAVINGS: 'Savings',
  MATURED_TERM: 'A fixed or call deposit that ended',
  RENEWING_TERM: 'A fixed deposit that renews by itself',
};

const manages = (holder: PermissionHolder, branchId: string) =>
  withViews([UNCLAIMED_MANAGE]).every((code) => canActAtBranch(holder, code, branchId));
const decides = (holder: PermissionHolder, branchId: string) =>
  withViews([UNCLAIMED_APPROVE]).every((code) => canActAtBranch(holder, code, branchId));

/** The money is still in the account. */
const waits = (status: CaseStatus) => ['OPEN', 'NOTIFIED', 'PENDING'].includes(status);
const undecided = (status: CaseStatus) => status === 'OPEN' || status === 'NOTIFIED';

/** Whether the days of the notice are over on `today` (ISO). */
export const caseNoticeOver = (
  { noticeEndsOn }: Pick<UnclaimedCase, 'noticeEndsOn'>,
  today: string,
): boolean => noticeEndsOn !== null && fromWireDate(noticeEndsOn) < today;

export const takesCaseMinute = (
  holder: PermissionHolder,
  { status, needsMeeting, branchId }: Pick<UnclaimedCase, 'status' | 'needsMeeting' | 'branchId'>,
): boolean => needsMeeting && undecided(status) && manages(holder, branchId);

/** Why the money can't leave the account as it is now, or `null` when it can. An account that couldn't be read stops it. */
export function whatStopsIt(
  { status, presumedOn }: Pick<UnclaimedCase, 'status' | 'presumedOn'>,
  account: Pick<DepositAccount, 'status' | 'balance' | 'availableBalance' | 'savings'> | null,
): string | null {
  if (!waits(status)) return null;
  if (account === null) {
    return "The account couldn't be read, so the money can't leave it now. Reload the page to go on.";
  }
  const used = account.savings?.lastMemberActivityOn ?? null;
  if (used !== null && fromWireDate(used) >= fromWireDate(presumedOn)) {
    return `The member used the account on ${formatBusinessDate(used, 'short')}, so the money stays theirs. Ask to bring the account back into use.`;
  }
  if (account.status === 'FROZEN') {
    return 'The account is frozen. It has to be unfrozen before the money can leave it.';
  }
  if (isPositiveAmount(subtractAmounts(account.balance, account.availableBalance))) {
    return 'Part of the money is pledged or held by a court. That has to end before the money can leave.';
  }
  return null;
}

export type CaseAct = 'notice' | 'minute' | 'propose' | 'return' | 'reclaim' | ProposalAct;

interface Scene {
  holder: PermissionHolder;
  userId: string;
  selectedBranchId: string | null;
  secondPerson: SwitchState;
  branchName: string;
  /** ISO. */
  today: string;
  /** What `whatStopsIt` found. */
  stopped: boolean;
  /** Whether the member's return can be asked now: the account's state, and no other request waits. */
  returnable: boolean;
}

/** What this person can do with a case, the next step first, and what they need to know. */
export function caseActs(
  one: Pick<
    UnclaimedCase,
    | 'status'
    | 'branchId'
    | 'noticeEndsOn'
    | 'needsMeeting'
    | 'minuteAttached'
    | 'proposedBy'
    | 'destination'
  >,
  scene: Scene,
): { acts: CaseAct[]; note?: string } {
  const { holder, branchId } = { holder: scene.holder, branchId: one.branchId };
  const manager = manages(holder, branchId);
  const asksReturn =
    scene.returnable &&
    (waits(one.status) || one.status === 'RESERVED') &&
    withViews([familyInfo('savings').accountMaintain]).every((code) =>
      canActAtBranch(holder, code, branchId),
    );
  const back: CaseAct[] = asksReturn ? ['return'] : [];
  if (one.status === 'PENDING') {
    const found = proposalActs({
      proposedBy: one.proposedBy ?? '',
      callerId: scene.userId,
      decides: decides(holder, branchId),
      proposes: manager,
      secondPerson: scene.secondPerson,
      subject: 'this',
    });
    const approves = found.acts.includes('approve');
    const here = branchId === scene.selectedBranchId;
    const acts = found.acts.filter((act) => act !== 'approve' || (here && !scene.stopped));
    const note =
      approves && !here && !scene.stopped
        ? `Select ${scene.branchName} to approve this: the money leaves that branch's books.`
        : found.note;
    return { acts: [...acts, ...back], ...(note !== undefined && { note }) };
  }
  if (!manager) return { acts: back };
  if (one.status === 'REMITTED') return { acts: ['reclaim'] };
  if (!undecided(one.status)) return { acts: back };
  const minuteMissing = one.needsMeeting && !one.minuteAttached;
  const ready =
    one.status === 'NOTIFIED' &&
    caseNoticeOver(one, scene.today) &&
    !minuteMissing &&
    !scene.stopped;
  return {
    acts: [
      ...(ready ? (['propose'] as const) : []),
      'notice',
      ...(one.needsMeeting ? (['minute'] as const) : []),
      ...back,
    ],
  };
}

export interface CaseStep {
  id: 'member' | 'kin' | 'days' | 'minute' | 'approval';
  label: string;
  done: boolean;
  detail: string;
}

/** What the law asks for before the money leaves, in order. */
export function caseSteps(one: UnclaimedCase, today: string): CaseStep[] {
  const day = (wire: string) => formatBusinessDate(wire, 'short');
  const left = one.amount !== null;
  const told = one.memberToldOn !== null || one.kinToldOn !== null;
  return [
    {
      id: 'member',
      label: 'Tell the member',
      done: one.memberToldOn !== null,
      detail:
        one.memberToldOn !== null
          ? `Told on ${day(one.memberToldOn)}.`
          : told
            ? 'They could not be reached, so their next of kin was told.'
            : 'Tell the member, or their next of kin when they can’t be reached.',
    },
    {
      id: 'kin',
      label: 'Tell the next of kin',
      done: one.kinToldOn !== null,
      detail:
        one.kinToldOn !== null
          ? `Told on ${day(one.kinToldOn)}.`
          : 'Needed only when the member can’t be reached.',
    },
    {
      id: 'days',
      label: `Wait ${String(one.noticeDays)} days`,
      done: caseNoticeOver(one, today) || left,
      detail:
        one.noticeEndsOn === null
          ? 'The days start when somebody was told.'
          : caseNoticeOver(one, today)
            ? `Over since ${day(one.noticeEndsOn)}.`
            : `Until ${day(one.noticeEndsOn)}.`,
    },
    ...(one.needsMeeting
      ? [
          {
            id: 'minute' as const,
            label: 'Minute of the general meeting',
            done: one.minuteAttached,
            detail: one.minuteAttached
              ? 'It shows that the members agreed.'
              : 'It has to show that the members agreed.',
          },
        ]
      : []),
    {
      id: 'approval',
      label: 'A second person approves',
      done: left,
      detail: left
        ? 'The money left the account, and the account closed.'
        : one.status === 'PENDING'
          ? 'Waiting for their decision.'
          : 'Once everything above is done, propose it.',
    },
  ];
}

/** What approving does. */
export const approvalWords = (destination: Destination, amount: string | null): string => {
  const what =
    amount === null ? 'The whole balance' : `The whole balance, ${amount} with any interest due,`;
  return destination === 'AUTHORITY'
    ? `${what} goes to the authority that keeps unclaimed money, and the account closes. The member then claims it there.`
    : `${what} goes to the SACCO's reserve, and the account closes. The member can still claim it from the SACCO.`;
};
