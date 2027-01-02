import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DecidePage } from '@/modules/lending/applications/decide-page';
import { UUID_PATTERN } from '@/lib/api/wire';

export const metadata: Metadata = { title: 'Decide on a loan' };

export default async function DecideOnApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<{ amount?: string | string[] }>;
}) {
  const [{ applicationId }, { amount }] = await Promise.all([params, searchParams]);
  if (!UUID_PATTERN.test(applicationId)) notFound();
  return (
    <DecidePage
      applicationId={applicationId}
      asked={typeof amount === 'string' ? amount : undefined}
    />
  );
}
