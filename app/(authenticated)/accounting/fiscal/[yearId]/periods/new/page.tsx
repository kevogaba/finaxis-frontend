import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { FiscalPeriod } from '@/modules/accounting/fiscal/fiscal-contract';
import { AddPeriodForm } from '@/modules/accounting/fiscal/components/add-period-form';
import { DEFAULT_FISCAL_PAGE_SIZE } from '@/modules/accounting/fiscal/fiscal-query';
import { canAddPeriod, canCreateFiscalYear } from '@/modules/accounting/fiscal/fiscal-rules';
import {
  getFiscalYear,
  isFiscalNotFound,
  listFiscalPeriods,
} from '@/modules/accounting/fiscal/fiscal-service';
import { nextPeriodStart } from '@/modules/accounting/fiscal/fiscal-form-schema';

export const metadata: Metadata = { title: 'Add a period' };

interface AddPeriodPageProps {
  params: Promise<{ yearId: string }>;
}

/**
 * Append the next period of a year (`fiscal_period.open`). The start is pre-filled with the next
 * slot: the day after the last period ends, or the year's start for a year with none. A fully
 * divided year has no slot, so the page says why instead of showing the form.
 */
export default async function AddPeriodPage({ params }: AddPeriodPageProps) {
  const { yearId } = await params;
  if (!UUID_PATTERN.test(yearId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Fiscal calendar"
      title="Add a period"
      description="A new period starts the day after the last one ends. It is added at the end of the year."
    />
  );

  if (!canCreateFiscalYear(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const year = await load(getFiscalYear(yearId));
  if (!year.ok) {
    if (isFiscalNotFound(year.problem.code)) notFound();
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={year.problem} />
        </Paper>
      </>
    );
  }

  const backLink = (
    <Button component={NextLink} href={`/accounting/fiscal/${yearId}`} variant="outlined">
      Back to {year.value.name}
    </Button>
  );
  if (!canAddPeriod(holder, year.value)) {
    return (
      <>
        {header}
        <Paper>
          <Box sx={{ p: 4.5, display: 'grid', gap: 3, justifyItems: 'start' }}>
            <Typography sx={{ color: 'text.secondary' }}>
              This year is already divided into periods.
            </Typography>
            {backLink}
          </Box>
        </Paper>
      </>
    );
  }

  // The last period is on the last page of the year's periods (date order); read it for the slot.
  const first = await load(
    listFiscalPeriods({
      fiscalYearId: yearId,
      status: null,
      page: 0,
      size: DEFAULT_FISCAL_PAGE_SIZE,
    }),
  );
  if (!first.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={first.problem} />
        </Paper>
      </>
    );
  }
  let lastPeriod: FiscalPeriod | null = null;
  const lastPage = first.value.page.totalPages - 1;
  if (first.value.page.totalItems > 0) {
    const tail =
      lastPage === 0
        ? first
        : await load(
            listFiscalPeriods({
              fiscalYearId: yearId,
              status: null,
              page: lastPage,
              size: DEFAULT_FISCAL_PAGE_SIZE,
            }),
          );
    if (!tail.ok) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={tail.problem} />
          </Paper>
        </>
      );
    }
    lastPeriod = tail.value.items.at(-1) ?? null;
  }

  return (
    <>
      {header}
      <Paper>
        <AddPeriodForm
          yearId={yearId}
          defaultStartDate={nextPeriodStart(year.value, lastPeriod)}
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={`/accounting/fiscal/${yearId}`}
        />
      </Paper>
    </>
  );
}
