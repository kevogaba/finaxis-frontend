import type { Metadata } from 'next';
import { EditSignatoryPage } from '@/modules/members/applications/components/edit-signatory-page';

export const metadata: Metadata = { title: 'Edit signatory role' };

export default async function EditSignatoryRolePage({
  params,
}: {
  params: Promise<{ memberId: string; signatoryId: string }>;
}) {
  const { memberId, signatoryId } = await params;
  return <EditSignatoryPage memberId={memberId} edits={{ signatoryId }} />;
}
