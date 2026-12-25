import type { Metadata } from 'next';
import { EditDocumentPage } from '@/modules/members/applications/components/edit-document-page';

export const metadata: Metadata = { title: 'Add document' };

export default async function AddDocumentPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  return <EditDocumentPage memberId={(await params).memberId} />;
}
