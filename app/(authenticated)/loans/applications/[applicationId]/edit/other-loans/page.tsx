import type { Metadata } from 'next';
import { EditApplicationPage } from '@/modules/lending/applications/edit-page';

export const metadata: Metadata = { title: 'Change the other loans' };

export default async function EditOtherLoansPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  return <EditApplicationPage applicationId={(await params).applicationId} part="other-loans" />;
}
