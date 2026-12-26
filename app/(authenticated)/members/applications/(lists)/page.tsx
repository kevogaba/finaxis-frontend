import type { Metadata } from 'next';
import { toSearchParams } from '@/lib/api/query-string';
import { ApplicationList } from '@/modules/members/applications/components/application-list';
import { APPLICATION_STAGES } from '@/modules/members/applications/stages';

export const metadata: Metadata = { title: 'Applications' };

/** Applications being filled in. */
export default async function DraftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ApplicationList stage={APPLICATION_STAGES[0]} params={toSearchParams(await searchParams)} />
  );
}
