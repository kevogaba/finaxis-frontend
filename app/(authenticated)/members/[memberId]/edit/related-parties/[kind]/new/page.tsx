import type { Metadata } from 'next';
import { EditRelatedPartyPage } from '@/modules/members/applications/components/edit-related-party-page';

export const metadata: Metadata = { title: 'Add a person to an application' };

export default async function AddRelatedPartyPage({
  params,
}: {
  params: Promise<{ memberId: string; kind: string }>;
}) {
  const { memberId, kind } = await params;
  return <EditRelatedPartyPage memberId={memberId} kindPath={kind} />;
}
