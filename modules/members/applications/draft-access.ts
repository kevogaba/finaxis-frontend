import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { permissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import type { MemberRecord } from '../record/member-record-contract';
import {
  getMemberDocuments,
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
  getMemberSignatories,
} from '../record/member-record-service';
import { isIndividual } from '../register/member-rules';
import {
  draftEditBlock,
  draftSections,
  type DraftEditBlock,
  type DraftSection,
} from './application-rules';

/** `draftEditBlock` for the person signed in. */
export const editBlockFor = (
  member: MemberRecord,
  profile: BackendProfile | undefined,
): DraftEditBlock | null => draftEditBlock(member, profile?.user_id, permissionHolder(profile));

/** `draftSections` with the reads it needs, which the record's tabs share. */
export async function readDraftSections(member: MemberRecord): Promise<DraftSection[]> {
  const [identifiers, related, employment, signatories, documents] = await Promise.all([
    load(getMemberIdentifiers(member.id)),
    load(getMemberRelatedParties(member.id)),
    load(getMemberEmployments(member.id)),
    isIndividual(member.memberType) ? null : load(getMemberSignatories(member.id)),
    load(getMemberDocuments(member.id)),
  ]);
  return draftSections(
    member,
    identifiers.ok ? identifiers.value.identifiers : null,
    related.ok ? related.value.parties : null,
    employment.ok ? employment.value.employments : null,
    signatories?.ok ? signatories.value : null,
    documents.ok ? documents.value.documents : null,
  );
}
