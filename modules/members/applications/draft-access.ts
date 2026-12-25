import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import type { MemberRecord } from '../record/member-record-contract';
import { getMemberIdentifiers } from '../record/member-record-service';
import { draftEditBlock, type DraftEditBlock } from './application-rules';

/** `draftEditBlock` with the read it needs, made only when that read decides it. */
export async function readDraftEditBlock(
  member: MemberRecord,
  holder: PermissionHolder,
): Promise<DraftEditBlock | null> {
  const block = draftEditBlock(member, { masked: false }, holder);
  if (block === 'not-draft' || block === 'no-access') return block;
  const identifiers = await load(getMemberIdentifiers(member.id));
  return draftEditBlock(member, identifiers.ok ? identifiers.value : null, holder);
}
