import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { KycQueueTable } from '@/modules/members/kyc/components/kyc-review-tables';
import {
  KYC_QUEUE_PATH,
  OPEN_REVIEW_STATUSES,
  parseKycQuery,
} from '@/modules/members/kyc/kyc-query';
import { listOpenReviews } from '@/modules/members/kyc/kyc-service';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { countLabel, SCOPED_MEMBERS_NOTE } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'KYC reviews' };

/** The KYC reviews still to be done or approved, the earliest due first. */
export default async function KycReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseKycQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow={membersWorkspace.name}
      title="KYC reviews"
      description="Members whose details have to be checked again. One person submits a review, and somebody else approves it."
    />
  );
  if (!canAnywhere(holder, MEMBER_VIEW)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [reviews, timeZone] = await Promise.all([
    load(listOpenReviews(query)),
    getOrganisationTimeZone(),
  ]);
  if (reviews.ok) {
    const page = lastPageIfPastEnd(reviews.value.page);
    if (page !== null) {
      redirect(hrefWith(KYC_QUEUE_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = reviews.ok ? reviews.value.items : [];
  const person = await readPeople(
    items.map(({ submittedBy }) => submittedBy),
    profile,
  );
  const scoped = !canTenantWide(holder, MEMBER_VIEW);
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={
              reviews.ok
                ? countLabel(
                    reviews.value.page.totalItems,
                    { one: 'review', many: 'reviews' },
                    scoped,
                  )
                : ''
            }
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'Any status',
                options: OPEN_REVIEW_STATUSES.map((status) => ({
                  value: status,
                  label: humanizeEnum(status),
                })),
              },
              {
                kind: 'select',
                name: 'overdue',
                label: 'Overdue',
                allLabel: 'Either',
                options: [
                  { value: 'true', label: 'Overdue' },
                  { value: 'false', label: 'Not overdue' },
                ],
              },
              { kind: 'date', name: 'due_before', label: 'Due before' },
            ]}
          />
          <ListNavigationProgress />
          {scoped && (
            <Box sx={{ px: 4, pt: 3 }}>
              <Alert severity="info">{SCOPED_MEMBERS_NOTE}</Alert>
            </Box>
          )}
          <ListBusyRegion>
            {!reviews.ok ? (
              <ErrorState problem={reviews.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No KYC reviews"
                description={
                  (query.status ?? query.overdue ?? query.dueBefore)
                    ? 'No review matches these filters.'
                    : 'Nobody has a review to be done.'
                }
              />
            ) : (
              <KycQueueTable reviews={items} person={person} timeZone={timeZone} />
            )}
            {reviews.ok && <TablePaginationBar page={reviews.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
