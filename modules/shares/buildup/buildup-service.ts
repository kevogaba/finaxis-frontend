import 'server-only';
import { canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { branchCursorPath, type BranchCursorQuery } from '@/lib/api/branch-cursor-query';
import { load } from '@/lib/api/load';
import type { ProblemView } from '@/lib/api/problem';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getMemberRelatedParties } from '@/modules/members/record/member-record-service';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import {
  nomineeDivisionSchema,
  shareArrearsPageSchema,
  type NomineeDivision,
} from './buildup-contract';

/** One page of the members behind today, by member id, in the branches the reader may view. */
export const listShareArrears = (query: BranchCursorQuery) =>
  apiGet(branchCursorPath('/api/v1/share-buildup-arrears', query), shareArrearsPageSchema);

export type NomineeParts =
  | { kind: 'failed'; problem: ProblemView }
  | { kind: 'read'; division: NomineeDivision; names: ReadonlyMap<string, string> };

/**
 * How the account of a member who died divides among their nominees, or `null` for a member who
 * leaves for another reason, which the platform alone knows (`shares.member_not_deceased`). The
 * platform names nobody (SG-9), so the names come from the member's record where it can be read.
 */
export async function readNomineeParts(
  account: { id: string; memberId: string },
  holder: PermissionHolder,
): Promise<NomineeParts | null> {
  const [division, parties] = await Promise.all([
    load(
      apiGet(
        `/api/v1/share-accounts/${uuidSchema.parse(account.id)}/nominee-parts`,
        nomineeDivisionSchema,
      ),
    ),
    canAnywhere(holder, MEMBER_VIEW) ? load(getMemberRelatedParties(account.memberId)) : null,
  ]);
  if (!division.ok) {
    return division.problem.code === 'shares.member_not_deceased'
      ? null
      : { kind: 'failed', problem: division.problem };
  }
  return {
    kind: 'read',
    division: division.value,
    names: new Map(
      parties?.ok ? parties.value.parties.map(({ id, fullName }) => [id, fullName]) : [],
    ),
  };
}
