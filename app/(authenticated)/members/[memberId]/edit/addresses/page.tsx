import type { Metadata } from 'next';
import { EditAddressesPage } from '@/modules/members/applications/components/edit-addresses-page';

export const metadata: Metadata = { title: 'Add addresses' };

export default async function AddAddressesPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  return <EditAddressesPage memberId={(await params).memberId} />;
}
