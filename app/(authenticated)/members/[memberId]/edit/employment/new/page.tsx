import type { Metadata } from 'next';
import { EditEmploymentPage } from '@/modules/members/applications/components/edit-employment-page';

export const metadata: Metadata = { title: 'Add employment' };

export default async function AddEmploymentPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  return <EditEmploymentPage memberId={(await params).memberId} />;
}
