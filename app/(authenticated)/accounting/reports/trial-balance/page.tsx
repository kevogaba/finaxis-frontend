import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { withViews } from '@/auth/permission-views';
import { canAllAtBranch, canTenantWide } from '@/auth/permissions';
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
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { getFiscalPeriod } from '@/modules/accounting/fiscal/fiscal-service';
import { completeWindow, windowProblem } from '@/modules/accounting/posted-journals/posted-query';
import { ReportNotes } from '@/modules/accounting/reports/components/report-notes';
import { ReportScopeLine } from '@/modules/accounting/reports/components/report-scope-line';
import { TrialBalanceExport } from '@/modules/accounting/reports/components/trial-balance-export';
import { TrialBalanceTable } from '@/modules/accounting/reports/components/trial-balance-table';
import { loadReportContext } from '@/modules/accounting/reports/report-context';
import { parsePeriodicReportQuery } from '@/modules/accounting/reports/report-query';
import {
  reportNotes,
  reportProblem,
  resolveReportBranch,
  windowProblemMessage,
} from '@/modules/accounting/reports/report-rules';
import { reportHref, canonicalReportUrl } from '@/modules/accounting/reports/report-url';
import { getTrialBalance, type ReportScope } from '@/modules/accounting/reports/report-service';

export const metadata: Metadata = { title: 'Trial balance' };

const PATH = '/accounting/reports/trial-balance';
const EYEBROW = accountingWorkspace.name;
const TITLE = 'Trial balance';
const DESCRIPTION = 'Every account with a balance or a movement, proven balanced by the platform.';
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';
/** The URL key and the platform's parameter: leaves this window's closing journals out. */
const EXCLUDE_CLOSING = 'exclude_closing_journals';
const BEFORE_CLOSING_NOTE =
  'Year-end closing journals dated in this window are left out, so income and expense show their balances before the close. The other reports and the account ledgers include them, except the income statement.';
const EXPORT_CODE = 'accounting_report.export';
const NO_PERIOD_NAME = 'the chosen period';

/** The span the report covers: one fiscal period, or an ISO window with both ends. */
type Span =
  { kind: 'period'; fiscalPeriodId: string } | { kind: 'window'; from: string; to: string };

interface TrialBalancePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The trial balance of a fiscal period or a date window (R1, R4-R6, R10). The URL is made canonical
 * first; a window the platform would refuse is named and never sent; then the one report read.
 */
export default async function TrialBalancePage({ searchParams }: TrialBalancePageProps) {
  const params = toSearchParams(await searchParams);
  const requested = parsePeriodicReportQuery(params);
  const excludeClosing = params.get(EXCLUDE_CLOSING) === 'true';
  const context = await loadReportContext();
  const headerWith = (actions?: ReactNode) => (
    <PageHeader eyebrow={EYEBROW} title={TITLE} description={DESCRIPTION} actions={actions} />
  );
  const header = headerWith();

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

  // R4: the canonical URL. A branch the reader cannot see stays in the URL, so its note can show (R3).
  const canonical = canonicalReportUrl(PATH, params, {
    fiscal_period_id: span.kind === 'period' ? span.fiscalPeriodId : null,
    from: span.kind === 'window' ? span.from : null,
    to: span.kind === 'window' ? span.to : null,
    branch_id: branch.dropped ? requested.branchId : branch.branchId,
    [EXCLUDE_CLOSING]: excludeClosing ? 'true' : null,
  });
  if (canonical !== null) redirect(canonical);

  const branchName =
    branch.branchId === null
      ? null
      : (context.branchOptions.find((option) => option.value === branch.branchId)?.label ?? null);
  const notes = reportNotes({
    scope: context.scope,
    branchId: branch.branchId,
    branchName,
    dropped: branch.dropped,
  });
  const branchField: ToolbarField = {
    kind: 'select',
    name: 'branch_id',
    label: 'Branch',
    options: context.branchOptions,
    ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
  };
  const closingField: ToolbarField = {
    kind: 'select',
    name: EXCLUDE_CLOSING,
    label: 'Year-end closing journals',
    allLabel: 'Included',
    options: [{ value: 'true', label: 'Left out' }],
  };
  const fields: ToolbarField[] =
    span.kind === 'window'
      ? [
          { kind: 'date', name: 'from', label: 'From', clears: ['fiscal_period_id'] },
          { kind: 'date', name: 'to', label: 'To', clears: ['fiscal_period_id'] },
          branchField,
          closingField,
        ]
      : [branchField, closingField];
  const branchLabel = branch.branchId === null ? 'All branches' : (branchName ?? 'this branch');

  /** The page around a toolbar and a body: the header, the filters, the notes, then the body. */
  const frame = (
    body: ReactNode,
    chips: readonly ToolbarChip[],
    resultLabel: string,
    actions?: ReactNode,
  ) => (
    <>
      {headerWith(actions)}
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

  if (span.kind === 'window') {
    const problem = windowProblem(span.from, span.to);
    if (problem !== null) {
      return frame(
        <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
          <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>
        </Box>,
        [],
        'No report run',
      );
    }
  }

  // The period's name is read only where the holder may (R5); the report read is the one report read.
  const readName = span.kind === 'period' && canTenantWide(context.holder, 'fiscal_period.view');
  const readRange: ReportScope =
    span.kind === 'period'
      ? { fiscalPeriodId: span.fiscalPeriodId }
      : { from: span.from, to: span.to };
  const [result, periodResult] = await Promise.all([
    load(getTrialBalance(readRange, branch.branchId, excludeClosing)),
    readName ? load(getFiscalPeriod(span.fiscalPeriodId)) : null,
  ]);
  const knownPeriod = periodResult?.ok ? periodResult.value : null;
  const periodName = span.kind === 'period' ? (knownPeriod?.name ?? NO_PERIOD_NAME) : null;
  const chips: ToolbarChip[] =
    periodName === null
      ? []
      : [{ label: `Fiscal period: ${periodName}`, removeParam: 'fiscal_period_id' }];

  if (!result.ok) {
    const problem = reportProblem(result.problem.code, {
      periodScoped: span.kind === 'period',
    });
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
          {span.kind === 'period' && knownPeriod !== null && (
            <Link
              component={NextLink}
              href={reportHref(PATH, {
                from: fromWireDate(knownPeriod.startDate),
                to: fromWireDate(knownPeriod.endDate),
                branch_id: branch.branchId,
                [EXCLUDE_CLOSING]: excludeClosing ? 'true' : null,
              })}
              underline="hover"
            >
              Use dates instead
            </Link>
          )}
        </Box>,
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

  const report = result.value;
  const fromIso = fromWireDate(report.fromDate);
  const toIso = fromWireDate(report.toDate);
  const ledgerHref = (accountId: string) =>
    reportHref(`/accounting/reports/ledger/${accountId}`, {
      from: fromIso,
      to: toIso,
      branch_id: branch.branchId,
    });
  const accountCount = report.lines.length;
  // The platform checks both codes for the branch the report names, or tenant-wide without one.
  const mayExport = canAllAtBranch(context.holder, withViews([EXPORT_CODE]), branch.branchId);
  const exportQuery = new URLSearchParams(
    span.kind === 'period'
      ? { fiscal_period_id: span.fiscalPeriodId }
      : { from: span.from, to: span.to },
  );
  if (branch.branchId !== null) exportQuery.set('branch_id', branch.branchId);
  if (excludeClosing) exportQuery.set(EXCLUDE_CLOSING, 'true');

  return frame(
    <>
      <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3, pb: 2 }}>
        <ReportScopeLine
          fromDate={report.fromDate}
          toDate={report.toDate}
          periodName={periodName}
          branchLabel={branchLabel}
        />
        {excludeClosing && <Alert severity="info">{BEFORE_CLOSING_NOTE}</Alert>}
        {span.kind === 'period' && (
          <Link
            component={NextLink}
            href={reportHref(PATH, {
              from: fromIso,
              to: toIso,
              branch_id: branch.branchId,
              [EXCLUDE_CLOSING]: excludeClosing ? 'true' : null,
            })}
            underline="hover"
          >
            Use dates instead
          </Link>
        )}
      </Box>
      <TrialBalanceTable report={report} ledgerHref={ledgerHref} />
    </>,
    chips,
    `${accountCount} ${accountCount === 1 ? 'account' : 'accounts'} on this report`,
    mayExport ? <TrialBalanceExport query={exportQuery.toString()} /> : undefined,
  );
}
