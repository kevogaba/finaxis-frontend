import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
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
import { DepositStatementTable } from '@/modules/deposits/accounts/components/deposit-statement-table';
import { PrintStatement } from '@/modules/deposits/accounts/components/print-statement';
import { statementPath } from '@/modules/deposits/accounts/deposit-account-rules';
import {
  getDepositAccount,
  getDepositStatement,
} from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { readMembers } from '@/modules/members/data-requests/request-service';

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

interface DepositStatementPageProps {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The account's movements between two dates with the balance after each, as the account ledger does:
 * the address holds the dates and one sealed cursor. */
export default async function DepositStatementPage({
  params,
  searchParams,
}: DepositStatementPageProps) {
  const { family: slug, accountId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, family)) return null; // the layout says so
  const [record, businessDate, timeZone] = await Promise.all([
    load(getDepositAccount(family, accountId)), // cached: the layout's read
    load(getBusinessDate()),
    getOrganisationTimeZone(),
  ]);
  if (!record.ok) return null; // the layout renders the failure
  const requested = parseLedgerQuery(query);
  const window = completeWindow(
    requested.from,
    requested.to,
    referenceDate(businessDate.ok ? businessDate.value.date : null, timeZone),
  );
  const canonical = canonicalReportUrl(statementPath(family, accountId), query, window);
  if (canonical !== null) redirect(canonical);

  const frame = (label: string, content: ReactNode) => (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar timeZone={timeZone} resultLabel={label} fields={FIELDS} />
        <ListNavigationProgress />
        <ListBusyRegion>{content}</ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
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
    load(getDepositStatement(family, accountId, { ...window, size: requested.size, cursor }));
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
  const { account } = record.value;
  const [members, branches] = await Promise.all([
    readMembers([account.memberId], holder),
    resolveBranchNames([account.branchId], selected.profile),
  ]);
  const page = frame(
    `${String(shown)} ${shown === 1 ? 'movement' : 'movements'} on this page`,
    <>
      {note !== null && (
        <Box sx={{ px: 4, pt: 3 }}>
          <Alert severity="info" role="note">
            {CURSOR_NOTES[note]}
          </Alert>
        </Box>
      )}
      <DepositStatementTable statement={statement} firstPage={cursor === null} />
      {shown === 0 && <EmptyState title="Nothing moved this account between these dates." />}
      <CursorPaginationBar
        nextCursor={statement.nextCursor}
        shown={shown}
        defaultSize={DEFAULT_LEDGER_PAGE_SIZE}
        restart={note !== null}
        withoutTrail
      />
    </>,
  );
  return (
    <PageStack>
      <PrintStatement
        // Another account or other dates never keep the paper of the ones before.
        key={`${accountId} ${window.from} ${window.to}`}
        family={family}
        accountId={accountId}
        from={window.from}
        to={window.to}
        heading={{
          organisationName: selected.context.organization.name,
          branchName: branches.get(account.branchId) ?? `Branch ${shortId(account.branchId)}`,
          accountNumber: account.accountNumber,
          productName: account.productName,
          memberNumber: members.get(account.memberId)?.memberNumber ?? null,
        }}
      />
      {page}
    </PageStack>
  );
}
