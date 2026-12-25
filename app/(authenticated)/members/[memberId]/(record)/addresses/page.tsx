import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { readDraftEditBlock } from '@/modules/members/applications/draft-access';
import { AddressCards } from '@/modules/members/record/components/address-cards';
import { getMember } from '@/modules/members/record/member-record-service';

export default async function MemberAddressesPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const [member, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  const block = await readDraftEditBlock(
    member.value,
    permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined),
  );
  return (
    <PageStack>
      <AddressCards
        addresses={member.value.addresses}
        editHref={block === null ? `/members/${memberId}/edit/addresses` : undefined}
      />
    </PageStack>
  );
}
