import { toSearchParams } from '@/lib/api/query-string';
import { ApplicationList } from '@/modules/lending/applications/application-list';
import { parseToPayQuery } from '@/modules/lending/applications/application-query';
import { STATUS_LABELS, TO_PAY_PATH } from '@/modules/lending/applications/application-rules';
import { selectField } from '@/modules/lending/loans/components/loan-list';

/** Approved loans that wait for the member's answer, or for the money. */
export default async function ToPayApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseToPayQuery(params);
  const offered = query.status === 'OFFERED';
  return (
    <ApplicationList
      path={TO_PAY_PATH}
      params={params}
      query={query}
      // The first choice is what the list shows when none is made.
      fields={selectField('status', 'Status', STATUS_LABELS.ACCEPTED, [
        { value: 'OFFERED', label: STATUS_LABELS.OFFERED },
      ])}
      empty={
        offered
          ? {
              title: 'No offers wait',
              description: 'An approved loan shows here until the member agrees to it.',
            }
          : {
              title: 'Nothing to pay out',
              description: 'A loan shows here once the member has signed the agreement.',
            }
      }
    />
  );
}
