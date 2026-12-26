import type { Metadata } from 'next';
import { EditEmploymentPage } from '@/modules/members/applications/components/edit-employment-page';

export const metadata: Metadata = { title: 'Remove employment' };

export default async function RemoveEmploymentPage({
  params,
}: {
  params: Promise<{ memberId: string; employmentId: string }>;
}) {
  return <EditEmploymentPage {...await params} remove />;
}
