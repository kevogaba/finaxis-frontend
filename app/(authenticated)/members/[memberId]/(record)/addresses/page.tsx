import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { AddressCards } from '@/modules/members/record/components/address-cards';
import { getMember } from '@/modules/members/record/member-record-service';

export default async function MemberAddressesPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const member = await load(getMember(memberId)); // cached: the layout's read
  if (!member.ok) return null; // the layout renders the failure
  return (
    <PageStack>
      <AddressCards addresses={member.value.addresses} />
    </PageStack>
  );
}
