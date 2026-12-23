import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AddOutlined from '@mui/icons-material/AddOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ThresholdsTable } from '@/modules/accounting/balance-watch/components/thresholds-table';
import {
  parseThresholdsQuery,
  THRESHOLD_STATUSES,
} from '@/modules/accounting/balance-watch/threshold-query';
import {
  canProposeThresholds,
  canReadThresholds,
  THRESHOLDS_PATH,
} from '@/modules/accounting/balance-watch/threshold-rules';
import { listThresholds } from '@/modules/accounting/balance-watch/threshold-service';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';

export const metadata: Metadata = { title: 'Balance watch' };

interface ThresholdsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The balance-watch thresholds, and how the watch works (`gl_account.view`, tenant-wide). */
export default async function ThresholdsPage({ searchParams }: ThresholdsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseThresholdsQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Chart of accounts"
      title="Balance watch"
      description="The balance a suspense or clearing account may hold before it needs attention."
      actions={
        canProposeThresholds(holder) ? (
          <Button
            component={NextLink}
            href={`${THRESHOLDS_PATH}/new`}
            variant="contained"
            startIcon={<AddOutlined />}
          >
            Propose threshold
          </Button>
        ) : undefined
      }
    />
  );

  if (profile === undefined || !canReadThresholds(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, currency, timeZone] = await Promise.all([
    load(listThresholds(query)),
    readFunctionalCurrency(holder, null),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const { items: thresholds, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(THRESHOLDS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const names = await resolveUserNames(thresholds.map((threshold) => threshold.proposedBy));

  return (
    <>
      {header}
      <Box sx={{ display: 'grid', gap: 4 }}>
        <SectionCard title="How the watch works">
          <Box sx={{ px: 4.5, py: 4, display: 'grid', gap: 3 }}>
            <Typography variant="body2" sx={{ maxWidth: 730 }}>
              Set Balance watch on an account in the chart to Suspense or Clearing. Its record then
              shows whether its balance across all branches is over the approved threshold for that
              kind.
            </Typography>
            <Typography variant="body2" sx={{ maxWidth: 730 }}>
              There is one threshold for each kind. A new one replaces it once a different person
              approves it. To stop watching an account, clear its Balance watch.
            </Typography>
          </Box>
        </SectionCard>
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={timeZone}
              resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'threshold' : 'thresholds'}`}
              fields={[
                {
                  kind: 'select',
                  name: 'status',
                  label: 'Status',
                  allLabel: 'All statuses',
                  options: THRESHOLD_STATUSES,
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {thresholds.length > 0 ? (
                <ThresholdsTable
                  thresholds={thresholds}
                  functionalCurrency={currency}
                  names={names}
                  callerId={profile.user_id}
                  timeZone={timeZone}
                />
              ) : query.status !== null ? (
                <EmptyState title="No thresholds match" description="Change or clear the filter." />
              ) : (
                <EmptyState
                  title="No thresholds yet"
                  description="Someone proposes a threshold, and a different person approves it before it is used."
                />
              )}
              {page.totalItems > 0 && <TablePaginationBar page={page} />}
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      </Box>
    </>
  );
}
