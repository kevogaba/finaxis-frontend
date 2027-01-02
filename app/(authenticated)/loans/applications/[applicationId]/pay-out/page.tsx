import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PayOutPage } from '@/modules/lending/agreements/pay-out-page';

export const metadata: Metadata = { title: 'Pay a loan out' };

interface PayOutRouteProps {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PayOutRoute({ params, searchParams }: PayOutRouteProps) {
  const { applicationId } = await params;
  if (!UUID_PATTERN.test(applicationId)) notFound();
  const asked = toSearchParams(await searchParams).get('amount') ?? undefined;
  return <PayOutPage applicationId={applicationId} asked={asked} />;
}
