import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { MEMBER_STATUS_APPROVE, MEMBER_STATUS_CHANGE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import type { StatusRequest } from './status-contract';
import { STATUS_KINDS, type StatusKind } from './status-query';

export type StatusAct = 'approve' | 'reject' | 'withdraw';

type Changed = Pick<MemberRecord, 'status' | 'homeBranchId'>;
type Asked = Pick<StatusRequest, 'kind' | 'status' | 'requestedBy'>;

/** The one status each change starts from. */
const FROM: Record<StatusKind, string> = {
  SUSPEND: 'ACTIVE',
  LIFT: 'SUSPENDED',
  REACTIVATE: 'DORMANT',
};

const KIND_LABELS: Record<StatusKind, { act: string; sentence: string }> = {
  SUSPEND: { act: 'Suspend member', sentence: 'suspend this member' },
  LIFT: { act: 'Lift suspension', sentence: 'lift this member’s suspension' },
  REACTIVATE: { act: 'Reactivate member', sentence: 'reactivate this member' },
};

const kindOf = (kind: string) => STATUS_KINDS.find((known) => known === kind);

export const statusKindLabel = (kind: string): string => {
  const known = kindOf(kind);
  return known ? KIND_LABELS[known].act : humanizeEnum(kind);
};
const kindInSentence = (kind: string): string => {
  const known = kindOf(kind);
  return known ? KIND_LABELS[known].sentence : 'change this member’s status';
};

const holds = (code: string, { homeBranchId }: Changed, holder: PermissionHolder) =>
  canAllAtBranch(holder, withViews([code]), homeBranchId);

/** What this person could ask for now. One waits at a time. */
export function statusAsk(
  member: Changed,
  latest: Pick<StatusRequest, 'status'> | null,
  holder: PermissionHolder,
): StatusKind | null {
  if (latest?.status === 'PENDING') return null;
  if (!holds(MEMBER_STATUS_CHANGE, member, holder) || !can(holder, MEMBER_STATUS_CHANGE)) {
    return null;
  }
  return STATUS_KINDS.find((kind) => FROM[kind] === member.status) ?? null;
}

/** With the right branch selected, and nothing in the way. */
function possibleActs(
  request: Asked,
  member: Changed,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): StatusAct[] {
  if (request.status !== 'PENDING' || userId === undefined) return [];
  const own = request.requestedBy === userId;
  // Where the switch can't be read, the platform's refusal explains (MG-26).
  const decides = (!own || secondPerson !== 'on') && holds(MEMBER_STATUS_APPROVE, member, holder);
  return [
    ...(decides ? (['approve', 'reject'] as const) : []),
    ...(own && holds(MEMBER_STATUS_CHANGE, member, holder) ? (['withdraw'] as const) : []),
  ];
}

const codeOf = (act: StatusAct) =>
  act === 'withdraw' ? MEMBER_STATUS_CHANGE : MEMBER_STATUS_APPROVE;

/** What this person can do to a member's status change now. */
export const statusActs = (
  request: Asked,
  member: Changed,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): StatusAct[] =>
  possibleActs(request, member, userId, holder, secondPerson).filter((act) =>
    can(holder, codeOf(act)),
  );

/** What stands between this person and the change, where they could act on it. */
export function statusNote(
  request: Asked,
  member: Changed,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): string | undefined {
  const possible = possibleActs(request, member, userId, holder, secondPerson);
  if (possible.length === 0) return undefined;
  if (!possible.some((act) => can(holder, codeOf(act)))) {
    return 'To act on this request, choose the member’s branch at the top of the page.';
  }
  return possible.includes('approve')
    ? undefined
    : 'You asked for this, so somebody else has to decide.';
}

/** Said on every tab of the record while one waits. */
export const waitingStatusNote = (
  latest: Pick<StatusRequest, 'kind' | 'status'> | null,
): string | undefined =>
  latest?.status === 'PENDING'
    ? `A request to ${kindInSentence(latest.kind)} is waiting for a decision. See it under Status changes.`
    : undefined;
