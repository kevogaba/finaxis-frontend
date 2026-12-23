import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AddOutlined from '@mui/icons-material/AddOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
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
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ExchangeRatesTable } from '@/modules/accounting/exchange-rates/components/exchange-rates-table';
import { RateSectionTabs } from '@/modules/accounting/exchange-rates/components/rate-section-tabs';
import { parseRatesQuery } from '@/modules/accounting/exchange-rates/rate-query';
import {
  canProposeRates,
  canReadRates,
  RATES_PATH,
} from '@/modules/accounting/exchange-rates/rate-rules';
import { listExchangeRates } from '@/modules/accounting/exchange-rates/rate-service';
import { EXCHANGE_RATE_STATUSES, EXCHANGE_RATE_TYPES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Exchange rates' };

interface ExchangeRatesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The reference exchange rates, newest proposal first (`exchange_rate.view`, tenant-wide). */
export default async function ExchangeRatesPage({ searchParams }: ExchangeRatesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseRatesQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const proposeButton = canProposeRates(holder) ? (
    <Button
      component={NextLink}
      href={`${RATES_PATH}/new`}
      variant="contained"
      startIcon={<AddOutlined />}
    >
      Propose rates
    </Button>
  ) : undefined;
  const header = (
    <PageHeader
      eyebrow="Accounting"
      title="Exchange rates"
      description="The approved rates that journals are checked against and foreign-currency balances are revalued at. Each rate says how much of your functional currency one unit of the other currency is worth."
      actions={proposeButton}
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

  const [result, timeZone] = await Promise.all([
    load(listExchangeRates(query)),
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

  const { items: rates, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(RATES_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }

  const names = await resolveUserNames(rates.map((rate) => rate.proposedBy));
  const filtered =
    query.currency !== null ||
    query.type !== null ||
    query.status !== null ||
    query.from !== null ||
    query.to !== null;

  return (
    <>
      {header}
      <RateSectionTabs />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'rate' : 'rates'}`}
            fields={[
              {
                kind: 'search',
                name: 'currency',
                label: 'Currency',
                placeholder: 'Such as USD',
                maxLength: 3,
                error: query.currencyInvalid ? 'Use a three-letter code.' : undefined,
              },
              {
                kind: 'select',
                name: 'type',
                label: 'Type',
                allLabel: 'All types',
                options: EXCHANGE_RATE_TYPES,
              },
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: EXCHANGE_RATE_STATUSES,
              },
              { kind: 'date', name: 'from', label: 'Rate date from' },
              { kind: 'date', name: 'to', label: 'Rate date to' },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {query.rangeInverted && (
              <Box sx={{ px: 4, pt: 3 }}>
                <Alert severity="info" role="note">
                  The end date is before the start date, so the dates are ignored.
                </Alert>
              </Box>
            )}
            {rates.length > 0 && (
              <ExchangeRatesTable
                rates={rates}
                names={names}
                callerId={profile.user_id}
                timeZone={timeZone}
              />
            )}
            {rates.length === 0 &&
              (filtered ? (
                <EmptyState title="No rates match" description="Change or clear the filters." />
              ) : (
                <EmptyState
                  title="No exchange rates yet"
                  description="Someone proposes a rate, and a different person approves it before it is used."
                />
              ))}
            {page.totalItems > 0 && <TablePaginationBar page={page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
