import type { Metadata } from 'next';
import { IdentifierChangePage } from '@/modules/members/changes/components/identifier-change-page';

export const metadata: Metadata = { title: 'Add number or contact' };

export default async function AddIdentifierPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  return <IdentifierChangePage {...await params} />;
}
