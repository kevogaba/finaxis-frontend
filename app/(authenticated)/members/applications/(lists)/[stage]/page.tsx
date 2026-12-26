import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toSearchParams } from '@/lib/api/query-string';
import { ApplicationList } from '@/modules/members/applications/components/application-list';
import { stageOf } from '@/modules/members/applications/stages';

export const metadata: Metadata = { title: 'Applications' };

/** The applications of one later stage. */
export default async function ApplicationStagePage({
  params,
  searchParams,
}: {
  params: Promise<{ stage: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const stage = stageOf((await params).stage);
  if (!stage) notFound();
  return <ApplicationList stage={stage} params={toSearchParams(await searchParams)} />;
}
