import { can, canAllAtBranch, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { isErased } from '../applications/application-rules';
import { storedAddressesWire, storedNamesWire } from '../applications/application-schemas';
import { MEMBER_CAPTURE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';

/** The members a change can be proposed to (`MemberChangeService`, `CHANGEABLE_STATUSES`). */
const CHANGEABLE = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING'];

export type ProposalBlock = 'not-changeable' | 'erased' | 'pending' | 'no-access' | 'select-branch';

/** Why this person can't propose a change to the member, or `null` when they can. */
export function proposalBlock(
  member: Pick<MemberRecord, 'status' | 'homeBranchId' | 'displayName' | 'pendingChangeId'>,
  holder: PermissionHolder,
): ProposalBlock | null {
  if (!CHANGEABLE.includes(member.status)) return 'not-changeable';
  if (isErased(member)) return 'erased';
  if (!canAllAtBranch(holder, withViews([MEMBER_CAPTURE]), member.homeBranchId)) return 'no-access';
  if (member.pendingChangeId !== null) return 'pending';
  return can(holder, MEMBER_CAPTURE) ? null : 'select-branch';
}

/** The same whatever the order of an object's keys. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
      : entry,
  );

const SETS = ['identifiers', 'employments', 'related_parties'];

/**
 * What a form saves, as the sections a change states: of a member's main details only those that
 * differ, because the platform refuses a change with one that doesn't. A set is stated whole, and
 * the platform says when nothing in it differs.
 */
export function statedSections(
  member: Pick<
    MemberRecord,
    'homeBranchId' | 'preferredLanguage' | 'person' | 'displayName' | 'addresses'
  >,
  body: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  if ('signatories' in body) return { signatories: body };
  if (SETS.some((set) => set in body)) return { ...body };
  const held: Record<string, unknown> = {
    home_branch_id: member.homeBranchId,
    preferred_language: member.preferredLanguage,
    ...storedNamesWire(member),
    addresses: storedAddressesWire(member),
  };
  return Object.fromEntries(
    Object.entries(body).flatMap(([key, value]) => {
      if (value === undefined || canonical(value) === canonical(held[key])) return [];
      return [key === 'person' || key === 'name' ? ['identity', { [key]: value }] : [key, value]];
    }),
  );
}
