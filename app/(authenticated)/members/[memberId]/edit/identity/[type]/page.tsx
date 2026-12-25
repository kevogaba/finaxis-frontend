import type { Metadata } from 'next';
import { IdentifierChangePage } from '@/modules/members/changes/components/identifier-change-page';

export const metadata: Metadata = { title: 'Change number or contact' };

export default async function ChangeIdentifierPage({
  params,
}: {
  params: Promise<{ memberId: string; type: string }>;
}) {
  return <IdentifierChangePage {...await params} />;
}
