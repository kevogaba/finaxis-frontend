import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AddOutlined from '@mui/icons-material/AddOutlined';
import Alert from '@mui/material/Alert';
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
import { RateSectionTabs } from '@/modules/accounting/exchange-rates/components/rate-section-tabs';
import { TolerancesTable } from '@/modules/accounting/exchange-rates/components/tolerances-table';
import { canReadRates } from '@/modules/accounting/exchange-rates/rate-rules';
import { parseTolerancesQuery } from '@/modules/accounting/exchange-rates/tolerance-query';
import {
  canProposeTolerances,
  checkStateText,
  TOLERANCES_PATH,
} from '@/modules/accounting/exchange-rates/tolerance-rules';
import {
  listTolerances,
  readApprovedTolerances,
} from '@/modules/accounting/exchange-rates/tolerance-service';
import { EXCHANGE_RATE_TOLERANCE_STATUSES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Exchange rate tolerances' };

interface TolerancesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The exchange rate tolerances, and what they do (`exchange_rate.view`, tenant-wide). */
export default async function TolerancesPage({ searchParams }: TolerancesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseTolerancesQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Exchange rates"
      title="Exchange rate tolerances"
      description="How far a journal's exchange rate may be from the approved daily rate."
      actions={
        canProposeTolerances(holder) ? (
          <Button
            component={NextLink}
            href={`${TOLERANCES_PATH}/new`}
            variant="contained"
            startIcon={<AddOutlined />}
          >
            Propose tolerance
          </Button>
        ) : undefined
      }
    />
  );

  if (profile === undefined || !canReadRates(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, approved, timeZone] = await Promise.all([
    load(listTolerances(query)),
    readApprovedTolerances(),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    return (
      <>
        {header}
        <RateSectionTabs />
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const { items: tolerances, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(TOLERANCES_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const names = await resolveUserNames(tolerances.map((tolerance) => tolerance.proposedBy));

  return (
    <>
      {header}
      <RateSectionTabs />
      <Box sx={{ display: 'grid', gap: 4 }}>
        <SectionCard title="How the check works">
          <Box sx={{ px: 4.5, py: 4, display: 'grid', gap: 3 }}>
            <Alert severity="info" role="note">
              {checkStateText(approved)}
            </Alert>
            <Typography variant="body2" sx={{ maxWidth: 730 }}>
              When a journal has a line in a foreign currency, its rate is compared with the newest
              approved daily rate for that currency, no later than the posting date and no older
              than the tolerance allows. The journal is refused when its rate is outside the band,
              or when there is no rate to compare with. This happens when it is submitted and again
              when it is approved.
            </Typography>
            <Typography variant="body2" sx={{ maxWidth: 730 }}>
              A currency&apos;s own tolerance is used instead of the default, but only while a
              default is in force. Reversals, revaluations, opening balances and year-end closing
              journals aren&apos;t checked.
            </Typography>
          </Box>
        </SectionCard>
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={timeZone}
              resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'tolerance' : 'tolerances'}`}
              fields={[
                {
                  kind: 'select',
                  name: 'status',
                  label: 'Status',
                  allLabel: 'All statuses',
                  options: EXCHANGE_RATE_TOLERANCE_STATUSES,
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {tolerances.length > 0 && (
                <TolerancesTable
                  tolerances={tolerances}
                  names={names}
                  callerId={profile.user_id}
                  timeZone={timeZone}
                />
              )}
              {tolerances.length === 0 &&
                (query.status !== null ? (
                  <EmptyState
                    title="No tolerances match"
                    description="Change or clear the filter."
                  />
                ) : (
                  <EmptyState
                    title="No tolerances yet"
                    description="Someone proposes a tolerance, and a different person approves it before it is used."
                  />
                ))}
              {page.totalItems > 0 && <TablePaginationBar page={page} />}
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      </Box>
    </>
  );
}
