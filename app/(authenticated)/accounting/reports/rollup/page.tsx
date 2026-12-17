import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { canTenantWide } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import {
  ListToolbar,
  type ToolbarChip,
  type ToolbarField,
} from '@/components/data-display/list-toolbar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { getFiscalPeriod } from '@/modules/accounting/fiscal/fiscal-service';
import { completeWindow, windowProblem } from '@/modules/accounting/posted-journals/posted-query';
import { ReportNotes } from '@/modules/accounting/reports/components/report-notes';
import { ReportScopeLine } from '@/modules/accounting/reports/components/report-scope-line';
import { RollupTable } from '@/modules/accounting/reports/components/rollup-table';
import { loadReportContext } from '@/modules/accounting/reports/report-context';
import { parseRollupQuery } from '@/modules/accounting/reports/report-query';
import {
  reportNotes,
  reportProblem,
  resolveReportBranch,
  windowProblemMessage,
} from '@/modules/accounting/reports/report-rules';
import { getAccountRollup, type ReportScope } from '@/modules/accounting/reports/report-service';
import { reportHref, canonicalReportUrl } from '@/modules/accounting/reports/report-url';

export const metadata: Metadata = { title: 'Account roll-up' };

const PATH = '/accounting/reports/rollup';
const EYEBROW = accountingWorkspace.name;
const TITLE = 'Account roll-up';
const DESCRIPTION =
  "The chart as a tree, with each account's own movement and its sub-accounts' movement.";
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';
const NO_PERIOD_NAME = 'the chosen period';
const NOTE_CURRENCY = "Amounts are in the organisation's functional currency.";
const NOT_IN_CHART = "That account isn't in the chart.";

/** The span the report covers: one fiscal period, or an ISO window with both ends. */
type Span =
  { kind: 'period'; fiscalPeriodId: string } | { kind: 'window'; from: string; to: string };

interface RollupPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The account roll-up over a fiscal period or a date window, rooted at a chart account or the whole
 * chart (R1, R4-R6, R12). The URL is made canonical first; a window the platform would refuse is named
 * and never sent; then the one report read. The functional currency is read with `settings.view`.
 */
export default async function RollupPage({ searchParams }: RollupPageProps) {
  const params = toSearchParams(await searchParams);
  const requested = parseRollupQuery(params);
  const context = await loadReportContext();
  const header = <PageHeader eyebrow={EYEBROW} title={TITLE} description={DESCRIPTION} />;

  if (context.kind === 'forbidden') {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState description={FORBIDDEN_DESCRIPTION} />
        </Paper>
      </>
    );
  }

  const span: Span =
    requested.scope.kind === 'period'
      ? { kind: 'period', fiscalPeriodId: requested.scope.fiscalPeriodId }
      : {
          kind: 'window',
          ...completeWindow(requested.scope.from, requested.scope.to, context.reference),
        };

  const branch = resolveReportBranch(
    requested.branchId,
    context.scope,
    context.branchOptions,
    context.selectedBranchId,
  );
  const rootAccountId = requested.rootAccountId;

  // R4: the canonical URL. A branch the reader cannot see stays in the URL, so its note can show (R3).
  const canonical = canonicalReportUrl(PATH, params, {
    fiscal_period_id: span.kind === 'period' ? span.fiscalPeriodId : null,
    from: span.kind === 'window' ? span.from : null,
    to: span.kind === 'window' ? span.to : null,
    branch_id: branch.dropped ? requested.branchId : branch.branchId,
    root_account_id: rootAccountId,
  });
  if (canonical !== null) redirect(canonical);

  const branchName =
    branch.branchId === null
      ? null
      : (context.branchOptions.find((option) => option.value === branch.branchId)?.label ?? null);
  const branchLabel = branch.branchId === null ? 'All branches' : (branchName ?? 'this branch');
  const branchField: ToolbarField = {
    kind: 'select',
    name: 'branch_id',
    label: 'Branch',
    options: context.branchOptions,
    ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
  };
  const fields: ToolbarField[] =
    span.kind === 'window'
      ? [
          { kind: 'date', name: 'from', label: 'From', clears: ['fiscal_period_id'] },
          { kind: 'date', name: 'to', label: 'To', clears: ['fiscal_period_id'] },
          branchField,
        ]
      : [branchField];

  // The scope every link on this page keeps: the period, or the window's dates.
  const scopeQuery =
    span.kind === 'period'
      ? { fiscal_period_id: span.fiscalPeriodId }
      : { from: span.from, to: span.to };
  const wholeChartHref = reportHref(PATH, { ...scopeQuery, branch_id: branch.branchId });

  const frame = (
    body: ReactNode,
    notes: readonly string[],
    chips: readonly ToolbarChip[],
    resultLabel: string,
  ) => (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={context.timeZone}
            resultLabel={resultLabel}
            fields={fields}
            chips={chips}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            <ReportNotes notes={notes} />
            {body}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );

  const baseNotes = reportNotes({
    scope: context.scope,
    branchId: branch.branchId,
    branchName,
    dropped: branch.dropped,
  });

  if (span.kind === 'window') {
    const problem = windowProblem(span.from, span.to);
    if (problem !== null) {
      return frame(
        <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
          <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>
        </Box>,
        baseNotes,
        [],
        'No report run',
      );
    }
  }

  // The period's name and dates are read only where the holder may (R5, R8); the currency with settings.view.
  const readName = span.kind === 'period' && canTenantWide(context.holder, 'fiscal_period.view');
  const readRange: ReportScope =
    span.kind === 'period'
      ? { fiscalPeriodId: span.fiscalPeriodId }
      : { from: span.from, to: span.to };
  const [result, periodResult, currency] = await Promise.all([
    load(getAccountRollup(readRange, branch.branchId, rootAccountId)),
    readName ? load(getFiscalPeriod(span.fiscalPeriodId)) : null,
    readFunctionalCurrency(context.holder, null),
  ]);
  // Only a period read carries dates; a window's result is null here.
  const period = periodResult?.ok ? periodResult.value : null;
  const periodName = span.kind === 'period' ? (period?.name ?? NO_PERIOD_NAME) : null;
  const chips: ToolbarChip[] =
    periodName === null
      ? []
      : [{ label: `Fiscal period: ${periodName}`, removeParam: 'fiscal_period_id' }];
  // The dates a ledger link opens with: the window, else the period's dates when they were read.
  const windowIso: { from: string; to: string } | null =
    span.kind === 'window'
      ? { from: span.from, to: span.to }
      : period !== null
        ? { from: fromWireDate(period.startDate), to: fromWireDate(period.endDate) }
        : null;
  const notes = currency === null ? [...baseNotes, NOTE_CURRENCY] : baseNotes;

  if (!result.ok) {
    if (
      rootAccountId !== null &&
      result.problem.code?.replace(/^accounting\./, '') === 'gl_account_not_found'
    ) {
      return frame(
        <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3, justifyItems: 'start' }}>
          <Alert severity="warning">{NOT_IN_CHART}</Alert>
          <Link component={NextLink} href={wholeChartHref} underline="hover">
            Whole chart
          </Link>
        </Box>,
        notes,
        chips,
        'No report run',
      );
    }
    const problem = reportProblem(result.problem.code, { periodScoped: span.kind === 'period' });
    if (problem?.kind === 'forbidden') {
      return (
        <>
          {header}
          <Paper>
            <ForbiddenState description={problem.message} />
          </Paper>
        </>
      );
    }
    if (problem?.kind === 'warning') {
      return frame(
        <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
          <Alert severity="warning">{problem.message}</Alert>
          {span.kind === 'period' && period !== null && (
            <Link
              component={NextLink}
              href={reportHref(PATH, {
                from: fromWireDate(period.startDate),
                to: fromWireDate(period.endDate),
                branch_id: branch.branchId,
              })}
              underline="hover"
            >
              Use dates instead
            </Link>
          )}
        </Box>,
        notes,
        chips,
        'No report run',
      );
    }
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const items = result.value.items;
  const root =
    rootAccountId === null ? null : items.find((node) => node.accountId === rootAccountId);
  const drillHref = (accountId: string) =>
    reportHref(PATH, { ...scopeQuery, branch_id: branch.branchId, root_account_id: accountId });
  const ledgerHref = (accountId: string) =>
    reportHref(`/accounting/reports/ledger/${accountId}`, {
      from: windowIso?.from,
      to: windowIso?.to,
      branch_id: branch.branchId,
    });
  const datesLine =
    span.kind === 'window'
      ? { from: toWireDate(span.from), to: toWireDate(span.to) }
      : period !== null
        ? { from: period.startDate, to: period.endDate }
        : null;

  return frame(
    <>
      <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3, pb: 2 }}>
        {datesLine !== null && (
          <ReportScopeLine
            fromDate={datesLine.from}
            toDate={datesLine.to}
            periodName={periodName}
            branchLabel={branchLabel}
          />
        )}
        {root !== null && root !== undefined && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {`Rolled up from ${root.accountCode} ${root.accountName}`}
          </Typography>
        )}
        {rootAccountId !== null && (
          <Link component={NextLink} href={wholeChartHref} underline="hover">
            Whole chart
          </Link>
        )}
      </Box>
      <RollupTable
        items={items}
        currency={currency}
        rootAccountId={rootAccountId}
        drillHref={drillHref}
        ledgerHref={ledgerHref}
      />
    </>,
    notes,
    chips,
    `${items.length} ${items.length === 1 ? 'account' : 'accounts'} on this report`,
  );
}
