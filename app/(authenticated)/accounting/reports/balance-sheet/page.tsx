import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { BalanceSheetView } from '@/modules/accounting/reports/components/balance-sheet-view';
import { ReportNotes } from '@/modules/accounting/reports/components/report-notes';
import { COMPARATIVE } from '@/modules/accounting/reports/report-comparison';
import { loadReportContext } from '@/modules/accounting/reports/report-context';
import { parseBalanceSheetQuery } from '@/modules/accounting/reports/report-query';
import { getBalanceSheet } from '@/modules/accounting/reports/report-service';
import {
  reportNotes,
  reportProblem,
  resolveReportBranch,
} from '@/modules/accounting/reports/report-rules';
import { canonicalReportUrl, reportHref } from '@/modules/accounting/reports/report-url';

export const metadata: Metadata = { title: 'Balance sheet' };

const EYEBROW = accountingWorkspace.name;
const PATH = '/accounting/reports/balance-sheet';
const DESCRIPTION = 'Assets, liabilities and equity as of a date, with earnings not yet closed.';
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';
const COMPARE_FIELD: ToolbarField = {
  kind: 'select',
  name: COMPARATIVE,
  label: 'Compare with',
  allLabel: 'Nothing',
  options: [{ value: 'true', label: 'A year earlier' }],
};

interface BalanceSheetPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The balance sheet as of a date (R13), one read per page (R20). The canonical URL carries the
 * date and branch (R4), and a read the platform refuses shows its named sentence under the toolbar
 * (R16). `comparative=true` sets the sheet a year earlier beside it. The balance sheet has no window rule (Assumption 3): any date is sent.
 */
export default async function BalanceSheetPage({ searchParams }: BalanceSheetPageProps) {
  const params = toSearchParams(await searchParams);
  const requested = parseBalanceSheetQuery(params);
  const comparative = params.get(COMPARATIVE) === 'true';
  const context = await loadReportContext();
  const header = <PageHeader eyebrow={EYEBROW} title="Balance sheet" description={DESCRIPTION} />;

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

  const asOf = requested.asOf ?? context.reference;
  const { branchId, dropped } = resolveReportBranch(
    requested.branchId,
    context.scope,
    context.branchOptions,
    context.selectedBranchId,
  );
  // A tenant-wide reader's unknown branch stays in the URL, so its note shows (as on journals).
  const branchWanted = dropped ? requested.branchId : branchId;
  const target = canonicalReportUrl(PATH, params, {
    as_of: asOf,
    branch_id: branchWanted,
    [COMPARATIVE]: comparative ? 'true' : null,
  });
  if (target !== null) redirect(target);

  const branchName = context.branchOptions.find((option) => option.value === branchId)?.label;
  const notes = reportNotes({
    scope: context.scope,
    branchId,
    branchName: branchName ?? null,
    dropped,
  });
  const fields: ToolbarField[] = [
    { kind: 'date', name: 'as_of', label: 'As of' },
    {
      kind: 'select',
      name: 'branch_id',
      label: 'Branch',
      options: context.branchOptions,
      // A scoped reader has no "all" choice: only its own branches are listed (R3).
      ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
    },
    COMPARE_FIELD,
  ];
  const ledgerHref = (accountId: string) =>
    reportHref(`/accounting/reports/ledger/${accountId}`, {
      from: `${asOf.slice(0, 4)}-01-01`,
      to: asOf,
      branch_id: branchId,
    });

  const read = await load(getBalanceSheet(asOf, branchId, comparative));
  const frame = (resultLabel: string, body: ReactNode) => (
    <>
      {header}
      <ListNavigationProvider>
        <PageStack>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={context.timeZone} resultLabel={resultLabel} fields={fields} />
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

  if (!read.ok) {
    const problem = reportProblem(read.problem.code, { periodScoped: false });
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
    return frame('No report run', <Alert severity="warning">{problem.message}</Alert>);
  }

  return frame(
    `As of ${formatBusinessDate(read.value.asOfDate, 'short')}`,
    <BalanceSheetView sheet={read.value} ledgerHref={ledgerHref} />,
  );
}
