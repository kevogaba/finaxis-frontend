import { parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { ApplicationList } from '@/modules/lending/applications/application-list';
import { APPLICATION_PAGE_SIZE } from '@/modules/lending/applications/application-query';
import { WAITING_PATH } from '@/modules/lending/applications/application-rules';

/** What the reader can decide on now, the most urgent first. */
export default async function WaitingApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  return (
    <ApplicationList
      path={WAITING_PATH}
      params={params}
      query={{ waitingForMe: true, ...parsePaging(params, APPLICATION_PAGE_SIZE) }}
      byBranch={false}
      empty={{
        title: 'Nothing waits for you',
        description:
          'An application shows here when it reaches a step you can decide on. Those you wrote down, sent for review or already decided on never do.',
      }}
    />
  );
}
