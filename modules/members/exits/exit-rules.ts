import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { MEMBER_EXIT_APPROVE, MEMBER_STATUS_CHANGE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import { isIndividual } from '../register/member-rules';
import type { MemberExit } from './exit-contract';
import { EXIT_KINDS, type EvidenceItem, type ExitKind } from './exit-query';

const KIND_LABELS: Record<ExitKind, string> = {
  VOLUNTARY: 'Leaving by choice',
  DECEASED: 'Died',
  EXPELLED: 'Expelled',
};
const kindOf = (kind: string) => EXIT_KINDS.find((known) => known === kind);

export const exitKindLabel = (kind: string): string => {
  const known = kindOf(kind);
  return known ? KIND_LABELS[known] : humanizeEnum(kind);
};

/** Why a member of this type can leave. Only a person dies. */
export const exitKindOptions = (memberType: string) =>
  EXIT_KINDS.filter((kind) => kind !== 'DECEASED' || isIndividual(memberType)).map((value) => ({
    value,
    label: KIND_LABELS[value],
  }));

type Leaver = Pick<MemberRecord, 'status' | 'homeBranchId'>;
const LEAVES_FROM: readonly string[] = ['ACTIVE', 'DORMANT', 'SUSPENDED'];

const holds = (code: string, { homeBranchId }: Leaver, holder: PermissionHolder) =>
  canAllAtBranch(holder, withViews([code]), homeBranchId);
const changesStatus = (member: Leaver, holder: PermissionHolder) =>
  holds(MEMBER_STATUS_CHANGE, member, holder) && can(holder, MEMBER_STATUS_CHANGE);

/** Whether this person can record that the member leaves. A status change that waits is decided
 * first. */
export const recordsExits = (member: Leaver, statusWaits: boolean, holder: PermissionHolder) =>
  !statusWaits && LEAVES_FROM.includes(member.status) && changesStatus(member, holder);

export const EVIDENCE_LABELS: Record<
  EvidenceItem,
  { label: string; add: string; replace: string }
> = {
  'signed-form': {
    label: 'Signed exit form',
    add: 'Add signed form',
    replace: 'Replace signed form',
  },
  'death-record': {
    label: 'Record of the death',
    add: 'Add record',
    replace: 'Replace record',
  },
  resolution: {
    label: 'Resolution reference',
    add: 'Add reference',
    replace: 'Change reference',
  },
};

interface Evidence {
  item: EvidenceItem;
  held: boolean;
  /** Without it, the exit can't be completed. */
  needed: boolean;
}

type Proven = Pick<
  MemberExit,
  | 'kind'
  | 'missingEvidence'
  | 'deathRecordDocumentId'
  | 'signedFormDocumentId'
  | 'resolutionReference'
>;

/** What proves this exit: one thing for each kind. The society's setting says whether a signed form
 * is needed, so the platform's own list is what counts. */
export function evidenceNeeds(exit: Proven): Evidence | null {
  const needed = (name: string) => exit.missingEvidence.includes(name);
  switch (kindOf(exit.kind)) {
    case 'VOLUNTARY':
      return {
        item: 'signed-form',
        held: exit.signedFormDocumentId !== null,
        needed: needed('SIGNED_FORM'),
      };
    case 'DECEASED':
      return {
        item: 'death-record',
        held: exit.deathRecordDocumentId !== null,
        needed: needed('DEATH_RECORD'),
      };
    case 'EXPELLED':
      return {
        item: 'resolution',
        held: exit.resolutionReference !== null,
        needed: needed('RESOLUTION_REFERENCE'),
      };
    case undefined:
      return null;
  }
}

export const mayAddEvidence = (
  exit: Pick<MemberExit, 'status'>,
  member: Leaver,
  holder: PermissionHolder,
) => exit.status === 'REQUESTED' && changesStatus(member, holder);

/** Whether this person completes exits at the member's branch, whichever branch is selected. */
export const completesExits = (member: Leaver, holder: PermissionHolder) =>
  holds(MEMBER_EXIT_APPROVE, member, holder);

export type ExitAct =
  'complete' | 'withdraw' | 'approve-withdrawal' | 'reject-withdrawal' | 'take-back';
const codeOf = (act: ExitAct) =>
  act === 'withdraw' || act === 'take-back' ? MEMBER_STATUS_CHANGE : MEMBER_EXIT_APPROVE;

type Open = Pick<
  MemberExit,
  'status' | 'withdrawal' | 'requestedBy' | 'makerIds' | 'readyToComplete'
>;

/** Whether this person may not take the next decision while its second person is on: who asked to
 * withdraw the exit, or whoever recorded it, stated its resolution or added its evidence. */
export const isExitMaker = (
  { withdrawal, requestedBy, makerIds }: Pick<Open, 'withdrawal' | 'requestedBy' | 'makerIds'>,
  userId: string | undefined,
) =>
  userId !== undefined &&
  (withdrawal
    ? withdrawal.requestedBy === userId
    : requestedBy === userId || makerIds.includes(userId));

/** With the right branch selected, and nothing in the way. */
function possibleActs(
  exit: Open,
  member: Leaver,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ExitAct[] {
  if (exit.status !== 'REQUESTED' || userId === undefined) return [];
  const changes = holds(MEMBER_STATUS_CHANGE, member, holder);
  const own = isExitMaker(exit, userId);
  // Where the switch can't be read, the platform's refusal explains (MG-26).
  const decides = (!own || secondPerson !== 'on') && holds(MEMBER_EXIT_APPROVE, member, holder);
  if (exit.withdrawal === null) {
    return [
      ...(exit.readyToComplete && decides ? (['complete'] as const) : []),
      ...(changes ? (['withdraw'] as const) : []),
    ];
  }
  return [
    ...(decides ? (['approve-withdrawal', 'reject-withdrawal'] as const) : []),
    ...(own && changes ? (['take-back'] as const) : []),
  ];
}

/** What this person can do to a member's exit now, beside its evidence. `secondPerson` is the switch
 * of the decision that comes next (`readExitSwitch`). */
export const exitActs = (
  exit: Open,
  member: Leaver,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ExitAct[] =>
  possibleActs(exit, member, userId, holder, secondPerson).filter((act) =>
    can(holder, codeOf(act)),
  );

/** What stands between this person and the exit, where they could act on it. */
export function exitNote(
  exit: Open,
  member: Leaver,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): string | undefined {
  const possible = possibleActs(exit, member, userId, holder, secondPerson);
  if (
    exit.withdrawal === null &&
    exit.readyToComplete &&
    isExitMaker(exit, userId) &&
    secondPerson === 'on' &&
    holds(MEMBER_EXIT_APPROVE, member, holder)
  ) {
    return exit.requestedBy === userId
      ? 'You recorded this exit, so somebody else has to complete it.'
      : 'You added to this exit, so somebody else has to complete it.';
  }
  if (possible.length === 0) return undefined;
  if (!possible.some((act) => can(holder, codeOf(act)))) {
    return 'To act on this exit, choose the member’s branch at the top of the page.';
  }
  return possible.every((act) => act === 'take-back')
    ? 'You asked to withdraw this exit, so somebody else has to decide.'
    : undefined;
}

/** How much of the notice is left, or `null` where there is none to count. */
export function noticeLeft({
  kind,
  daysRemaining,
}: Pick<MemberExit, 'kind' | 'daysRemaining'>): string | null {
  if (kind !== 'VOLUNTARY' || daysRemaining === null) return null;
  if (daysRemaining === 0) return 'the notice has ended';
  return `in ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'}`;
}

const EVIDENCE_NAMES: Readonly<Record<string, string>> = {
  SIGNED_FORM: 'The signed exit form',
  DEATH_RECORD: 'The record of the death',
  RESOLUTION_REFERENCE: 'The reference of the resolution',
};

/** Why an exit waits for the member's shares (platform #561), their deposits and savings (#600)
 * or their loans (#616), a sentence each. */
const CLEARANCE: Readonly<Record<string, string>> = {
  shares_not_transferred:
    'The member still holds shares. They are not paid back, so they have to go to another member or pay off a loan.',
  share_request_pending: 'A request about the member’s shares has to be decided.',
  share_opening_pending:
    'The opening balances that name the member’s shares have to be posted, or the member taken out of them.',
  loan_running:
    'The member still owes on a loan. It has to be paid, or cleared from their deposits, savings or shares.',
  loan_application_open:
    'An application for a loan is still open. It has to be decided, paid out or withdrawn.',
  deposit_request_pending:
    'A request about one of the member’s deposit or savings accounts has to be decided.',
  deposit_offset_pending:
    'A loan is to be paid from the member’s deposits. That has to be approved, rejected or taken back.',
  deposit_opening_pending:
    'The opening balances that name the member’s accounts have to be posted, or the member taken out of them.',
  deposit_withdrawal_waiting:
    'The member gave notice of a withdrawal. It has to be paid or cancelled.',
  deposit_instruction_active:
    'A standing instruction still moves the member’s savings. It has to be ended.',
  deposit_unclaimed_open:
    'The member’s savings are being handled as unclaimed. The account has to be brought back into use.',
  deposit_interest_year_pending:
    'A year’s interest on the member’s deposits is declared and not added yet. It has to be approved, or taken back.',
  deposit_account_frozen: 'One of the member’s accounts is frozen. It has to be unfrozen first.',
  deposit_hold_active:
    'Part of the member’s money is pledged for a loan or held by a court. That has to end.',
  deposit_term_running:
    'A fixed or call deposit is still running. It has to end, or be ended early.',
  deposit_nominees_incomplete:
    'The member died, and the shares of their nominees don’t add up to 100%.',
  deposit_interest_not_ready:
    'Daily interest is not worked out up to yesterday yet. The platform does that when a business day ends.',
  deposit_interest_rate_missing: 'No interest rate for people who leave this year is approved yet.',
  deposit_interest_tax_missing:
    'The regulatory pack doesn’t say what tax is taken from interest. A platform administrator has to publish it.',
};

/** One sentence for each known reason, and one for the product with the rest. */
function clearanceText({ product, reasons }: MemberExit['clearance'][number]): string[] {
  const others = reasons.filter((reason) => CLEARANCE[reason] === undefined);
  return [
    ...reasons.flatMap((reason) => CLEARANCE[reason] ?? []),
    ...(others.length > 0
      ? [
          `${humanizeEnum(product)} has to clear the member: ${others
            .map((reason) => humanizeEnum(reason).toLowerCase())
            .join(', ')}.`,
        ]
      : []),
  ];
}

/** What still stands between an open exit and its completion, in the order it is refused. */
export function exitBlockers(
  exit: Pick<
    MemberExit,
    | 'daysRemaining'
    | 'effectiveOn'
    | 'withdrawal'
    | 'missingEvidence'
    | 'clearance'
    | 'readyToComplete'
  >,
): string[] {
  if (exit.readyToComplete) return [];
  if (exit.daysRemaining === null) return ['The institution needs a business date.'];
  const named = [
    ...(exit.daysRemaining > 0
      ? [`The notice has to end. It runs until ${formatBusinessDate(exit.effectiveOn, 'short')}.`]
      : []),
    ...(exit.withdrawal ? ['The request to withdraw this exit has to be decided.'] : []),
    ...exit.missingEvidence.map(
      (name) => `${EVIDENCE_NAMES[name] ?? humanizeEnum(name)} has to be added.`,
    ),
    ...exit.clearance.flatMap(clearanceText),
  ];
  return named.length > 0
    ? named
    : ['A change to this member has to be decided. See it under Changes or Status changes.'];
}

/** Said on every tab of the record while the member is leaving. */
export function leavingNote(
  exit: Pick<MemberExit, 'kind' | 'status' | 'withdrawal' | 'effectiveOn' | 'daysRemaining'> | null,
): string | undefined {
  if (exit?.status !== 'REQUESTED') return undefined;
  if (exit.withdrawal) {
    return 'A request to withdraw this member’s exit is waiting for a decision. See it under Exits.';
  }
  if (exit.kind !== 'VOLUNTARY') return 'This member is leaving. See it under Exits.';
  return exit.daysRemaining === 0
    ? 'This member is leaving, and the notice has ended. See it under Exits.'
    : `This member is leaving. The exit takes effect on ${formatBusinessDate(exit.effectiveOn, 'short')}. See it under Exits.`;
}
