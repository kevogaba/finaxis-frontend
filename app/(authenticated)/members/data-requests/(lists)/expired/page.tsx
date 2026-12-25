import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { RequestProblem } from '@/modules/members/data-requests/components/request-problem';
import { ExpiredRecordTable } from '@/modules/members/data-requests/components/request-tables';
import {
  DATA_REQUESTS_PATH,
  recordsDataRequests,
} from '@/modules/members/data-requests/request-rules';
import { listExpiredRecords, readMembers } from '@/modules/members/data-requests/request-service';
import { DATA_REQUEST_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Records to erase' };

export default async function ExpiredRecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, DATA_REQUEST_VIEW)) return null; // the layout says so
  const records = await load(listExpiredRecords(parsePaging(params, 20)));
  if (records.ok) {
    const page = lastPageIfPastEnd(records.value.page);
    if (page !== null) {
      redirect(
        hrefWith(`${DATA_REQUESTS_PATH}/expired`, params, {
          page: page === 0 ? null : String(page),
        }),
      );
    }
  }
  const items = records.ok ? records.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  return (
    <SectionCard
      title="Kept past their time"
      description="Applications refused or withdrawn a year ago or more, and former members past the period the institution keeps them for. Nothing is erased by itself: each needs a request, and a second person."
    >
      {!records.ok ? (
        <RequestProblem problem={records.problem} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing to erase"
          description="Former members are listed only once the institution's settings say how long to keep them."
        />
      ) : (
        <ExpiredRecordTable
          records={items}
          members={members}
          canRecord={recordsDataRequests(holder)}
        />
      )}
      {records.ok && <TablePaginationBar page={records.value.page} />}
    </SectionCard>
  );
}
