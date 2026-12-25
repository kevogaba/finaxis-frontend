import type { Metadata } from 'next';
import { EditDocumentPage } from '@/modules/members/applications/components/edit-document-page';

export const metadata: Metadata = { title: 'Edit document details' };

export default async function EditDocumentDetailsPage({
  params,
}: {
  params: Promise<{ memberId: string; documentId: string }>;
}) {
  const { memberId, documentId } = await params;
  return <EditDocumentPage memberId={memberId} documentId={documentId} />;
}
