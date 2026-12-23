import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import {
  canReadThresholds,
  THRESHOLDS_PATH,
} from '@/modules/accounting/balance-watch/threshold-rules';
import {
  canReadClassifications,
  UNCLASSIFIED_PATH,
} from '@/modules/accounting/classification/classification-rules';
import { canCreateAccount } from '@/modules/accounting/chart/chart-rules';
import { ChartTable } from '@/modules/accounting/chart/components/chart-table';
import {
  DEFAULT_CHART_PAGE_SIZE,
  parseChartQuery,
  type ChartQuery,
} from '@/modules/accounting/chart/chart-query';
import { listGlAccounts } from '@/modules/accounting/chart/chart-service';

export const metadata: Metadata = { title: 'Chart of accounts' };

const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';

interface ChartPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The chart in code order, one cursor page at a time. The layout has already gated the workspace. */
export default async function ChartOfAccountsPage({ searchParams }: ChartPageProps) {
  const requested = parseChartQuery(toSearchParams(await searchParams));
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const mayCreate = canCreateAccount(holder);
  // A holder of fiscal or journal codes only reaches this URL with no chart read: show the state,
  // not the read's refusal in an error box.
  if (!holdsAccountingCode(holder, 'gl_account.view')) {
    return (
      <>
        <PageHeader eyebrow={accountingWorkspace.name} title="Chart of accounts" />
        <Paper>
          <ForbiddenState title="You don't have access to the chart of accounts" />
        </Paper>
      </>
    );
  }

  // A malformed trail is dropped whole, so the first page is read with the same filter and size.
  let query: ChartQuery = requested.malformed
    ? { ...requested, cursor: null, trail: [] }
    : requested;
  let note = requested.malformed;
  let result = await load(listGlAccounts(query));
  // The backend refuses a cursor it cannot read (400 invalid_parameter): show the first page.
  if (!result.ok && query.cursor !== null && result.problem.code === 'invalid_parameter') {
    note = true;
    query = { ...query, cursor: null, trail: [] };
    result = await load(listGlAccounts(query));
  }

  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Chart of accounts"
      description="Every general ledger account, in code order, with its class, usage and status."
      actions={
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          {canReadClassifications(holder) && (
            <Button component={NextLink} href={UNCLASSIFIED_PATH} variant="outlined">
              Unclassified accounts
            </Button>
          )}
          {canReadThresholds(holder) && (
            <Button component={NextLink} href={THRESHOLDS_PATH} variant="outlined">
              Balance watch
            </Button>
          )}
          {mayCreate && (
            <Button
              component={NextLink}
              href="/accounting/accounts/new"
              variant="contained"
              startIcon={<AddOutlined />}
            >
              New account
            </Button>
          )}
        </Box>
      }
    />
  );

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

  const { items: accounts, nextCursor } = result.value;
  const onFirstPage = query.cursor === null;
  const endOfList = accounts.length === 0 && !onFirstPage;
  const noAccountsAtAll = accounts.length === 0 && onFirstPage;
  const filtered = query.control !== null;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'} on this page`}
            fields={[
              {
                kind: 'select',
                name: 'control',
                label: 'Control',
                allLabel: 'All accounts',
                options: [
                  { value: 'true', label: 'Control accounts' },
                  { value: 'false', label: 'Other accounts' },
                ],
                // A new filter starts from the first page, never from a cursor of the old one.
                clears: ['cursor', 'trail'],
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {note && (
              <Box sx={{ px: 4, pt: 3 }}>
                <Alert severity="info" role="note">
                  {NOTE_INVALID_CURSOR}
                </Alert>
              </Box>
            )}
            {accounts.length > 0 && <ChartTable accounts={accounts} />}
            {endOfList && (
              <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  No more accounts.
                </Typography>
              </Box>
            )}
            {noAccountsAtAll && (
              <Box sx={{ display: 'grid', justifyItems: 'center' }}>
                <EmptyState
                  title={filtered ? 'No accounts match this filter.' : 'No accounts yet'}
                  description={
                    filtered
                      ? 'Clear the filter to see every account.'
                      : 'The chart of accounts is empty.'
                  }
                />
                {mayCreate && !filtered && (
                  <Button
                    component={NextLink}
                    href="/accounting/accounts/new"
                    variant="contained"
                    startIcon={<AddOutlined />}
                    sx={{ mb: 6 }}
                  >
                    New account
                  </Button>
                )}
              </Box>
            )}
            {!noAccountsAtAll && (
              <CursorPaginationBar
                nextCursor={nextCursor}
                shown={accounts.length}
                defaultSize={DEFAULT_CHART_PAGE_SIZE}
                restart={note}
              />
            )}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
