import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UUID_PATTERN } from '@/lib/api/wire';
import { StartPage } from '@/modules/lending/changes/start-page';

export const metadata: Metadata = { title: 'Start new payments' };

export default async function StartRoute({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  if (!UUID_PATTERN.test(applicationId)) notFound();
  return <StartPage applicationId={applicationId} />;
}
