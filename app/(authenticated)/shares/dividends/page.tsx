import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { DividendProblem } from '@/modules/shares/dividends/components/dividend-problem';
import { DividendTable } from '@/modules/shares/dividends/components/dividend-table';
import { DIVIDEND_STATUSES } from '@/modules/shares/dividends/dividend-contract';
import { parseDividendListQuery } from '@/modules/shares/dividends/dividend-query';
import {
  DIVIDEND_STATUS_LABELS,
  DIVIDENDS_PATH,
  preparesDividends,
} from '@/modules/shares/dividends/dividend-rules';
import { listDividends } from '@/modules/shares/dividends/dividend-service';
import { DIVIDEND_VIEW } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Dividends' };

interface DividendsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DividendsPage({ searchParams }: DividendsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseDividendListQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  if (!canTenantWide(holder, DIVIDEND_VIEW)) {
    return <DividendProblem title="Dividends" problem={null} />;
  }
  const dividends = await load(listDividends(query));
  if (!dividends.ok) return <DividendProblem title="Dividends" problem={dividends.problem} />;
  const { items, page } = dividends.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(DIVIDENDS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const person = await readPeople(
    items.map(({ createdBy }) => createdBy),
    profile,
  );
  return (
    <>
      <PageHeader
        eyebrow="Shares"
        title="Dividends"
        description="What members earn on their shares from a year’s surplus."
        actions={
          preparesDividends(holder) ? (
            <HeaderActions
              subject="dividends"
              primary={{ id: 'new', label: 'Declare dividend', href: `${DIVIDENDS_PATH}/new` }}
            />
          ) : undefined
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={`${String(page.totalItems)} ${page.totalItems === 1 ? 'dividend' : 'dividends'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: DIVIDEND_STATUSES.map((value) => ({
                  value,
                  label: DIVIDEND_STATUS_LABELS[value],
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length > 0 ? (
              <DividendTable dividends={items} person={person} />
            ) : query.status === undefined ? (
              <EmptyState
                title="No dividends yet"
                description="Once a year’s surplus is posted with an amount set aside for a dividend, you can declare one here."
              />
            ) : (
              <EmptyState
                title="No dividends match"
                description="Choose another status, or clear the filter."
              />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
