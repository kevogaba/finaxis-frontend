import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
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
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { RunsTable } from '@/modules/accounting/fx-revaluations/components/runs-table';
import { parseRunsQuery } from '@/modules/accounting/fx-revaluations/revaluation-query';
import {
  canReadRevaluations,
  periodRevaluationHref,
  REVALUATIONS_PATH,
} from '@/modules/accounting/fx-revaluations/revaluation-rules';
import { listRevaluationRuns } from '@/modules/accounting/fx-revaluations/revaluation-service';

export const metadata: Metadata = { title: 'FX revaluations' };

interface RevaluationsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The runs of every period, or of the one in the URL, newest first (`fx_revaluation.view`). */
export default async function RevaluationsPage({ searchParams }: RevaluationsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseRunsQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  // A run starts from a period: the filtered one, else one chosen in the fiscal calendar.
  const next =
    query.periodId !== null
      ? { href: periodRevaluationHref(query.periodId), label: 'Preview this period' }
      : canTenantWide(holder, 'fiscal_period.view')
        ? { href: '/accounting/fiscal', label: 'Choose a period' }
        : null;
  const allowed = profile !== undefined && canReadRevaluations(holder);
  const header = (
    <PageHeader
      eyebrow="Accounting"
      title="FX revaluations"
      description="At the end of a period, foreign-currency balances are restated at the approved closing rate, and the difference is posted as a gain or a loss."
      actions={
        allowed && next !== null ? (
          <Button component={NextLink} href={next.href} variant="contained">
            {next.label}
          </Button>
        ) : undefined
      }
    />
  );

  if (!allowed) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, timeZone] = await Promise.all([
    load(listRevaluationRuns(query)),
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

  const { items: runs, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(REVALUATIONS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }),
    );
  }
  const names = await resolveUserNames(runs.map((run) => run.createdBy));
  // A run carries its period's last day, not its name.
  const [first] = runs;
  const periodLabel =
    first === undefined
      ? 'One period'
      : `Period ending ${formatBusinessDate(first.revaluationDate, 'short')}`;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          {/* The period is the only filter, and it arrives by link: no filter, no toolbar. */}
          {query.periodId !== null && (
            <ListToolbar
              timeZone={timeZone}
              resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'run' : 'runs'}`}
              fields={[]}
              chips={[{ label: periodLabel, removeParam: 'fiscal_period_id' }]}
            />
          )}
          <ListNavigationProgress />
          <ListBusyRegion>
            {runs.length > 0 ? (
              <RunsTable runs={runs} names={names} callerId={profile.user_id} timeZone={timeZone} />
            ) : (
              <EmptyState
                title={
                  query.periodId === null
                    ? 'No revaluations yet'
                    : 'This period has not been revalued'
                }
                description="Open a period to see its foreign-currency balances and run a revaluation."
              />
            )}
            {page.totalItems > 0 && <TablePaginationBar page={page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
