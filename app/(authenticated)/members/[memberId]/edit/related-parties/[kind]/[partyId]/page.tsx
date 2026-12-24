import type { Metadata } from 'next';
import { EditRelatedPartyPage } from '@/modules/members/applications/components/edit-related-party-page';

export const metadata: Metadata = { title: 'Edit a person on an application' };

export default async function EditRelatedPersonPage({
  params,
}: {
  params: Promise<{ memberId: string; kind: string; partyId: string }>;
}) {
  const { memberId, kind, partyId } = await params;
  return <EditRelatedPartyPage memberId={memberId} kindPath={kind} partyId={partyId} />;
}
