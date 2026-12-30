import { notFound, redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ShareTable } from '@/modules/deposits/interest/components/interest-tables';
import { parseShareQuery } from '@/modules/deposits/interest/interest-query';
import { sharesPath, viewsInterest } from '@/modules/deposits/interest/interest-rules';
import { getDeclaration, listShares } from '@/modules/deposits/interest/interest-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

interface SharesPageProps {
  params: Promise<{ declarationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What each member gets, and who is still owed. */
export default async function SharesPage({ params, searchParams }: SharesPageProps) {
  const { declarationId } = await params;
  if (!UUID_PATTERN.test(declarationId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsInterest(holder)) return null; // the layout says so
  const read = await load(getDeclaration(declarationId)); // cached: the layout's read
  if (!read.ok) return null; // the layout renders the failure
  const { kind, status } = read.value;
  if (kind === 'INTERIM') notFound();
  const query = parseShareQuery(search);
  const shares = await load(listShares(declarationId, query));
  const lastPage = shares.ok ? lastPageIfPastEnd(shares.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(sharesPath(declarationId), search, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const items = shares.ok ? shares.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const total = shares.ok ? shares.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <SectionCard
        title="Members"
        description="Earned on is the balance the interest is worked out on. The tax shows once members are paid."
      >
        <ListToolbar
          timeZone="UTC"
          resultLabel={shares.ok ? `${String(total)} ${total === 1 ? 'account' : 'accounts'}` : ''}
          fields={[
            {
              kind: 'select',
              name: 'show',
              label: 'Show',
              allLabel: 'Everyone',
              options: [{ value: 'owed', label: 'Still owed' }],
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!shares.ok ? (
            <ErrorState problem={shares.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title={query.owed ? 'Nobody is owed' : 'No members yet'}
              description={
                query.owed
                  ? 'Everybody has their interest, or it isn’t recorded yet.'
                  : status === 'DRAFT'
                    ? 'Every member’s share is being worked out.'
                    : 'No account earned anything at this rate.'
              }
            />
          ) : (
            <ShareTable shares={items} status={status} members={members} />
          )}
          {shares.ok && <TablePaginationBar page={shares.value.page} />}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
