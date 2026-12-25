import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isAddressKind } from '@/modules/members/applications/application-schemas';
import { EditAddressesPage } from '@/modules/members/applications/components/edit-addresses-page';

export const metadata: Metadata = { title: 'Edit address' };

export default async function EditAddressPage({
  params,
}: {
  params: Promise<{ memberId: string; kind: string }>;
}) {
  const { memberId, kind } = await params;
  if (!isAddressKind(kind)) notFound();
  return <EditAddressesPage memberId={memberId} only={kind} />;
}
