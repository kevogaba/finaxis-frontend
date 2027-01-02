import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import {
  completeWindow,
  referenceDate,
  windowProblem,
} from '@/modules/accounting/posted-journals/posted-query';
import {
  DEFAULT_LEDGER_PAGE_SIZE,
  parseLedgerQuery,
} from '@/modules/accounting/reports/report-query';
import { windowProblemMessage } from '@/modules/accounting/reports/report-rules';
import { ledgerCursorRefusal } from '@/modules/accounting/reports/report-service';
import { canonicalReportUrl } from '@/modules/accounting/reports/report-url';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { PrintLoanStatement } from '@/modules/lending/loans/components/loan-papers';
import { LoanStatementTable } from '@/modules/lending/loans/components/loan-statement-table';
import {
  besideTheLoan,
  loanPath,
  loanStatementPath,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { getLoan, getLoanStatement } from '@/modules/lending/loans/loan-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Loan statement' };

const FIELDS: ToolbarField[] = [
  { kind: 'date', name: 'from', label: 'From', clears: ['cursor', 'trail'] },
  { kind: 'date', name: 'to', label: 'To', clears: ['cursor', 'trail'] },
];

/** Why the first page shows instead of the address's cursor. */
const CURSOR_NOTES = {
  malformed: 'That page link is no longer valid, so the first page is shown.',
  invalid:
    'That page has expired or belongs to another session, so the statement starts again from the first page.',
  stale:
    'Something was posted in these dates while you were paging, so the statement starts again from the first page.',
} as const;

interface LoanStatementPageProps {
  params: Promise<{ loanId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The loan itself between two dates with what was owed after each entry, as the account ledger does:
 * the address holds the dates and one sealed cursor. Interest, fees and penalties are beneath it. */
export default async function LoanStatementPage({ params, searchParams }: LoanStatementPageProps) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) {
    return <RecordProblemPage eyebrow="Loans · Loan" title="Statement" problem={null} />;
  }
  const [record, businessDate, timeZone] = await Promise.all([
    load(getLoan(loanId)),
    load(getBusinessDate()),
    getOrganisationTimeZone(),
  ]);
  if (!record.ok) {
    return <RecordProblemPage eyebrow="Loans · Loan" title="Statement" problem={record.problem} />;
  }
  const loan = record.value;
  const requested = parseLedgerQuery(query);
  const window = completeWindow(
    requested.from,
    requested.to,
    referenceDate(businessDate.ok ? businessDate.value.date : null, timeZone),
  );
  const canonical = canonicalReportUrl(loanStatementPath(loanId), query, window);
  if (canonical !== null) redirect(canonical);

  const beside = besideTheLoan(loan);
  const frame = (label: string, content: ReactNode, print?: ReactNode) => (
    <>
      <PageHeader eyebrow="Loans · Loan" title="Statement" description={loan.loanNumber} />
      <PageStack>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
          <Link component={NextLink} href={loanPath(loanId)}>
            Back to the loan
          </Link>
          {print}
        </Box>
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={timeZone} resultLabel={label} fields={FIELDS} />
            <ListNavigationProgress />
            <ListBusyRegion>{content}</ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
        <SectionCard
          title="Owed beside the loan, today"
          description="The table follows the loan itself. Interest, fees and penalties are kept apart."
        >
          <DescriptionList items={beside} />
        </SectionCard>
      </PageStack>
    </>
  );
  const problem = windowProblem(window.from, window.to);
  if (problem !== null) {
    return frame(
      'No statement read',
      <Box sx={{ px: 4, py: 3 }}>
        <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>
      </Box>,
    );
  }

  const read = (cursor: string | null) =>
    load(getLoanStatement(loanId, { ...window, size: requested.size, cursor }));
  let { cursor } = requested;
  let note: keyof typeof CURSOR_NOTES | null = requested.malformed ? 'malformed' : null;
  let result = await read(cursor);
  if (!result.ok && cursor !== null) {
    const refusal = ledgerCursorRefusal(result.problem.code);
    if (refusal !== null) {
      note = refusal;
      cursor = null;
      result = await read(cursor);
    }
  }
  if (!result.ok) return frame('No statement read', <ErrorState problem={result.problem} />);
  const statement = result.value;
  const shown = statement.lines.length;
  const [members, branches] = await Promise.all([
    readMembers([loan.memberId], holder),
    resolveBranchNames([loan.branchId], selected.profile),
  ]);
  return frame(
    `${String(shown)} ${shown === 1 ? 'entry' : 'entries'} on this page`,
    <>
      {note !== null && (
        <Box sx={{ px: 4, pt: 3 }}>
          <Alert severity="info" role="note">
            {CURSOR_NOTES[note]}
          </Alert>
        </Box>
      )}
      <LoanStatementTable statement={statement} firstPage={cursor === null} />
      {shown === 0 && <EmptyState title="Nothing changed the loan between these dates." />}
      <CursorPaginationBar
        nextCursor={statement.nextCursor}
        shown={shown}
        defaultSize={DEFAULT_LEDGER_PAGE_SIZE}
        restart={note !== null}
        withoutTrail
      />
    </>,
    <PrintLoanStatement
      // Other dates never keep the paper of the ones before.
      key={`${loanId} ${window.from} ${window.to}`}
      loanId={loanId}
      from={window.from}
      to={window.to}
      beside={beside}
      heading={{
        organisationName: selected.context.organization.name,
        branchName: branches.get(loan.branchId) ?? `Branch ${shortId(loan.branchId)}`,
        loanNumber: loan.loanNumber,
        productName: loan.productName,
        memberNumber: members.get(loan.memberId)?.memberNumber ?? null,
      }}
    />,
  );
}
