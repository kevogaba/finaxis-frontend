import type { Metadata } from 'next';
import { EditSignatoryPage } from '@/modules/members/applications/components/edit-signatory-page';

export const metadata: Metadata = { title: 'Edit signing rule' };

export default async function EditSigningRulePage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  return <EditSignatoryPage memberId={memberId} edits="rule" />;
}
