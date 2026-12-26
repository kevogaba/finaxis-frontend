import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { canAllAtBranch, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { load } from '@/lib/api/load';
import { proposalBlock } from '../changes/propose';
import { consentBlock } from '../consent/consent-access';
import { MEMBER_CAPTURE } from '../members-permissions';
import type { MemberRecord } from '../record/member-record-contract';
import {
  getMemberDocuments,
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberReadiness,
  getMemberRelatedParties,
  getMemberSignatories,
} from '../record/member-record-service';
import { isIndividual } from '../register/member-rules';
import {
  draftEditBlock,
  draftSections,
  isErased,
  type DraftEditBlock,
  type DraftSection,
} from './application-rules';
import { unknownReasons, withReadiness } from './readiness-rules';

/** `draftEditBlock` for the person signed in. */
export const editBlockFor = (
  member: MemberRecord,
  profile: BackendProfile | undefined,
): DraftEditBlock | null => draftEditBlock(member, profile?.user_id, permissionHolder(profile));

/** How this person changes the member's record, or `null` when they can't: a draft at once, by its
 * author, and somebody admitted by a change that a second person approves. */
export function editingFor(
  member: MemberRecord,
  profile: BackendProfile | undefined,
): { proposes: boolean } | null {
  if (editBlockFor(member, profile) === null) return { proposes: false };
  return proposalBlock(member, permissionHolder(profile)) === null ? { proposes: true } : null;
}

/** What the platform's own check of a draft found: `failed` when it couldn't be read, and `null`
 * for a reader it isn't open to. */
export type DraftCheck = { complete: boolean; unknown: string | null } | 'failed' | null;

export interface DraftProgress {
  sections: DraftSection[];
  checked: DraftCheck;
}

/** A draft's sections with the reads they need, which the record's tabs share, and what the platform
 * still asks for, for somebody who can capture at its branch. */
export async function readDraftProgress(
  member: MemberRecord,
  profile: BackendProfile | undefined,
): Promise<DraftProgress> {
  const holder = permissionHolder(profile);
  const asks =
    !isErased(member) && canAllAtBranch(holder, withViews([MEMBER_CAPTURE]), member.homeBranchId);
  const [identifiers, related, employment, signatories, documents, readiness] = await Promise.all([
    load(getMemberIdentifiers(member.id)),
    load(getMemberRelatedParties(member.id)),
    load(getMemberEmployments(member.id)),
    isIndividual(member.memberType) ? null : load(getMemberSignatories(member.id)),
    load(getMemberDocuments(member.id)),
    asks ? load(getMemberReadiness(member.id)) : null,
  ]);
  const sections = draftSections(
    member,
    identifiers.ok ? identifiers.value.identifiers : null,
    related.ok ? related.value.parties : null,
    employment.ok ? employment.value.employments : null,
    signatories?.ok ? signatories.value : null,
    documents.ok ? documents.value.documents : null,
  );
  if (!readiness?.ok) return { sections, checked: readiness === null ? null : 'failed' };
  const { requirements, blockedBy } = readiness.value;
  return {
    sections: withReadiness(sections, readiness.value, {
      href: consentBlock(member, holder) === null ? `/members/${member.id}/consents/new` : null,
    }),
    checked: {
      complete: requirements.length === 0 && blockedBy.length === 0,
      unknown: unknownReasons(blockedBy),
    },
  };
}
