import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import NextLink from '@/components/navigation/next-link';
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
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { canTenantWide } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { getFiscalPeriod } from '@/modules/accounting/fiscal/fiscal-service';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { completeWindow, windowProblem } from '@/modules/accounting/posted-journals/posted-query';
import { IncomeStatementView } from '@/modules/accounting/reports/components/income-statement-view';
import { ReportNotes } from '@/modules/accounting/reports/components/report-notes';
import { ReportScopeLine } from '@/modules/accounting/reports/components/report-scope-line';
import { COMPARATIVE } from '@/modules/accounting/reports/report-comparison';
import { loadReportContext } from '@/modules/accounting/reports/report-context';
import { parsePeriodicReportQuery } from '@/modules/accounting/reports/report-query';
import {
  reportNotes,
  reportProblem,
  resolveReportBranch,
  windowProblemMessage,
} from '@/modules/accounting/reports/report-rules';
import { getIncomeStatement, type ReportScope } from '@/modules/accounting/reports/report-service';
import { canonicalReportUrl, reportHref } from '@/modules/accounting/reports/report-url';

export const metadata: Metadata = { title: 'Income statement' };

const EYEBROW = accountingWorkspace.name;
const PATH = '/accounting/reports/income-statement';
const DESCRIPTION =
  'Income, expenses and net income over a fiscal period or a window of up to 366 days.';
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';
const FALLBACK_PERIOD_NAME = 'the chosen period';
const COMPARE_FIELD: ToolbarField = {
  kind: 'select',
  name: COMPARATIVE,
  label: 'Compare with',
  allLabel: 'Nothing',
  options: [{ value: 'true', label: 'A year earlier' }],
};

/** The span the statement covers: a fiscal period, or an ISO window already completed (R4). */
type Span =
  { kind: 'period'; fiscalPeriodId: string } | { kind: 'window'; from: string; to: string };

interface IncomeStatementPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The income statement over a fiscal period or a date window (R14), one read per page (R20). A
 * period is sent as `fiscal_period_id` alone; a window is canonicalised (R4) and checked before any
 * request (R6). `comparative=true` sets the statement a year earlier beside it. The period's name is read only with `fiscal_period.view` (R5).
 */
export default async function IncomeStatementPage({ searchParams }: IncomeStatementPageProps) {
  const params = toSearchParams(await searchParams);
  const requested = parsePeriodicReportQuery(params);
  const comparative = params.get(COMPARATIVE) === 'true';
  const compared = { [COMPARATIVE]: comparative ? 'true' : null };
  const context = await loadReportContext();
  const header = (
    <PageHeader eyebrow={EYEBROW} title="Income statement" description={DESCRIPTION} />
  );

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
  const { branchId, dropped } = resolveReportBranch(
    requested.branchId,
    context.scope,
    context.branchOptions,
    context.selectedBranchId,
  );
  // A tenant-wide reader's unknown branch stays in the URL, so its note shows (as on journals).
  const branchWanted = dropped ? requested.branchId : branchId;
  const target = canonicalReportUrl(
    PATH,
    params,
    span.kind === 'period'
      ? {
          fiscal_period_id: span.fiscalPeriodId,
          from: null,
          to: null,
          branch_id: branchWanted,
          ...compared,
        }
      : {
          fiscal_period_id: null,
          from: span.from,
          to: span.to,
          branch_id: branchWanted,
          ...compared,
        },
  );
  if (target !== null) redirect(target);

  const branchName = context.branchOptions.find((option) => option.value === branchId)?.label;
  const branchLabel = branchId === null ? 'All branches' : (branchName ?? 'this branch');
  const notes = reportNotes({
    scope: context.scope,
    branchId,
    branchName: branchName ?? null,
    dropped,
  });
  const branchField: ToolbarField = {
    kind: 'select',
    name: 'branch_id',
    label: 'Branch',
    options: context.branchOptions,
    // A scoped reader has no "all" choice: only its own branches are listed (R3).
    ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
  };
  const windowFields: ToolbarField[] = [
    { kind: 'date', name: 'from', label: 'From', clears: ['fiscal_period_id'] },
    { kind: 'date', name: 'to', label: 'To', clears: ['fiscal_period_id'] },
    branchField,
    COMPARE_FIELD,
  ];

  const frame = (
    fields: ToolbarField[],
    chips: ToolbarChip[],
    resultLabel: string,
    body: ReactNode,
  ) => (
    <>
      {header}
      <ListNavigationProvider>
        <PageStack>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={context.timeZone}
              resultLabel={resultLabel}
              fields={fields}
              chips={chips}
            />
            <ListNavigationProgress />
          </Paper>
          <ListBusyRegion>
            <PageStack>
              <ReportNotes notes={notes} />
              {body}
            </PageStack>
          </ListBusyRegion>
        </PageStack>
      </ListNavigationProvider>
    </>
  );

  // Window problems are named and never sent (R6); the toolbar stays usable to fix them.
  if (span.kind === 'window') {
    const problem = windowProblem(span.from, span.to);
    if (problem !== null) {
      return frame(
        windowFields,
        [],
        'No report run',
        <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>,
      );
    }
  }

  const reportScope: ReportScope =
    span.kind === 'period'
      ? { fiscalPeriodId: span.fiscalPeriodId }
      : { from: span.from, to: span.to };
  const [read, currency, periodRead] = await Promise.all([
    load(getIncomeStatement(reportScope, branchId, comparative)),
    readFunctionalCurrency(context.holder, null),
    span.kind === 'period' && canTenantWide(context.holder, 'fiscal_period.view')
      ? load(getFiscalPeriod(span.fiscalPeriodId))
      : Promise.resolve(null),
  ]);
  const knownPeriod = periodRead?.ok ? periodRead.value : null;
  const knownPeriodName = knownPeriod?.name ?? null;
  const periodName = knownPeriodName ?? FALLBACK_PERIOD_NAME;
  const periodChips: ToolbarChip[] =
    span.kind === 'period'
      ? [{ label: `Fiscal period: ${periodName}`, removeParam: 'fiscal_period_id' }]
      : [];
  const periodFields: ToolbarField[] = [branchField, COMPARE_FIELD];

  if (!read.ok) {
    const problem = reportProblem(read.problem.code, { periodScoped: span.kind === 'period' });
    if (problem === null) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={read.problem} />
          </Paper>
        </>
      );
    }
    if (problem.kind === 'forbidden') {
      return (
        <>
          {header}
          <Paper>
            <ForbiddenState description={problem.message} />
          </Paper>
        </>
      );
    }
    return frame(
      span.kind === 'period' ? periodFields : windowFields,
      periodChips,
      'No report run',
      <>
        <Alert severity="warning">{problem.message}</Alert>
        {span.kind === 'period' && knownPeriod !== null && (
          <Link
            component={NextLink}
            href={reportHref(PATH, {
              from: fromWireDate(knownPeriod.startDate),
              to: fromWireDate(knownPeriod.endDate),
              branch_id: branchId,
              ...compared,
            })}
            underline="hover"
          >
            Use dates instead
          </Link>
        )}
      </>,
    );
  }

  const statement = read.value;
  const fromISO = fromWireDate(statement.fromDate);
  const toISO = fromWireDate(statement.toDate);
  const ledgerHref = (accountId: string) =>
    reportHref(`/accounting/reports/ledger/${accountId}`, {
      from: fromISO,
      to: toISO,
      branch_id: branchId,
    });
  const lineCount = new Set(
    [statement, statement.comparative].flatMap((figures) =>
      figures === null
        ? []
        : [...figures.income.lines, ...figures.expenses.lines].map((line) => line.accountId),
    ),
  ).size;
  const resultLabel = `${lineCount} ${lineCount === 1 ? 'account' : 'accounts'} with movements`;
  const statementView = (
    <IncomeStatementView statement={statement} currency={currency} ledgerHref={ledgerHref} />
  );

  if (span.kind === 'period') {
    return frame(
      periodFields,
      periodChips,
      resultLabel,
      <>
        <ReportScopeLine
          fromDate={statement.fromDate}
          toDate={statement.toDate}
          periodName={knownPeriodName}
          branchLabel={branchLabel}
        />
        <Link
          component={NextLink}
          href={reportHref(PATH, { from: fromISO, to: toISO, branch_id: branchId, ...compared })}
          underline="hover"
        >
          Use dates instead
        </Link>
        {statementView}
      </>,
    );
  }

  return frame(
    windowFields,
    [],
    resultLabel,
    <>
      <ReportScopeLine
        fromDate={statement.fromDate}
        toDate={statement.toDate}
        periodName={null}
        branchLabel={branchLabel}
      />
      {statementView}
    </>,
  );
}
