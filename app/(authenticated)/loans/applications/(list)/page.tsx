import { toSearchParams } from '@/lib/api/query-string';
import { ApplicationList } from '@/modules/lending/applications/application-list';
import {
  APPLICATION_STATUSES,
  REVIEW_STAGES,
} from '@/modules/lending/applications/application-contract';
import { parseApplicationQuery } from '@/modules/lending/applications/application-query';
import {
  APPLICATIONS_PATH,
  REVIEW_STAGE_LABELS,
  STATUS_LABELS,
} from '@/modules/lending/applications/application-rules';
import { selectField } from '@/modules/lending/loans/components/loan-list';

/** Every application, the newest first. */
export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseApplicationQuery(params);
  const filtered = [query.status, query.stage, query.branchId, query.overdue].some(
    (value) => value !== undefined,
  );
  return (
    <ApplicationList
      path={APPLICATIONS_PATH}
      params={params}
      query={query}
      fields={[
        ...selectField(
          'status',
          'Status',
          'All statuses',
          APPLICATION_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })),
        ),
        ...selectField(
          'stage',
          'Waiting at',
          'Any step',
          REVIEW_STAGES.map((value) => ({ value, label: REVIEW_STAGE_LABELS[value] })),
        ),
        ...selectField('overdue', 'Decide by', 'Any day', [
          { value: 'true', label: 'The day is over' },
        ]),
      ]}
      empty={{
        title: 'No applications',
        description: filtered
          ? 'No applications match these filters.'
          : 'An application shows here once somebody writes it down.',
      }}
    />
  );
}
