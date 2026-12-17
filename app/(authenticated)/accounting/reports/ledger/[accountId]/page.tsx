import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { canTenantWide } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { isAccountNotFound } from '@/modules/accounting/chart/chart-rules';
import { getGlAccount } from '@/modules/accounting/chart/chart-service';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { completeWindow, windowProblem } from '@/modules/accounting/posted-journals/posted-query';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import { LedgerTable } from '@/modules/accounting/reports/components/ledger-table';
import { loadReportContext, type ReportContext } from '@/modules/accounting/reports/report-context';
import {
  DEFAULT_LEDGER_PAGE_SIZE,
  parseLedgerQuery,
} from '@/modules/accounting/reports/report-query';
import {
  reportNotes,
  reportProblem,
  resolveReportBranch,
  windowProblemMessage,
} from '@/modules/accounting/reports/report-rules';
import {
  getAccountLedger,
  getAccountRollup,
  ledgerCursorRefusal,
} from '@/modules/accounting/reports/report-service';
import { canonicalReportUrl } from '@/modules/accounting/reports/report-url';

export const metadata: Metadata = { title: 'Account ledger' };

const EYEBROW = accountingWorkspace.name;
const DESCRIPTION =
  'Every line posted to this account in the window, oldest first, with a running balance.';
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';

/** Why the page shows its first page instead of the URL's cursor (R7). */
const CURSOR_NOTES = {
  malformed: 'That page link is no longer valid, so the first page is shown.',
  invalid:
    'That ledger page has expired or belongs to another session (page links last 30 minutes), so the first page is shown.',
  stale:
    'New postings landed in this window while you were paging, so the ledger starts again from the first page.',
} as const;

type CursorNote = keyof typeof CURSOR_NOTES;

interface AccountLedgerPageProps {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * An account's ledger (R7, R11): one keyset-style page of movements, oldest first, inside a window
 * (`from` to `to`) and optionally one branch. The URL carries one sealed cursor and no trail; a
 * cursor the platform refuses shows the first page with its own note. A window the platform would
 * refuse is named and never sent (R6). The account name is read once, on the chart or the roll-up
 * (R8).
 */
export default async function AccountLedgerPage({ params, searchParams }: AccountLedgerPageProps) {
  const { accountId: routeAccountId } = await params;
  if (!UUID_PATTERN.test(routeAccountId)) notFound();
  // An upper-case id in the path is the same account: the roll-up's ids are lower-case (S6-3).
  const accountId = routeAccountId.toLowerCase();

  const context = await loadReportContext();
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title="Account ledger"
      description={DESCRIPTION}
      actions={
        <Link component={NextLink} href="/accounting/reports" underline="hover">
          Back to reports
        </Link>
      }
    />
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

  const query = toSearchParams(await searchParams);
  const requested = parseLedgerQuery(query);
  const window = completeWindow(requested.from, requested.to, context.reference);
  const branch = resolveReportBranch(
    requested.branchId,
    context.scope,
    context.branchOptions,
    context.selectedBranchId,
  );

  // R4: the window and the branch are canonical in the URL (a change drops the cursor and trail);
  // `fiscal_period_id` is not a ledger scope, so it is dropped too. A branch the reader cannot see
  // stays in the URL, so its note shows (R3).
  const canonical = canonicalReportUrl(`/accounting/reports/ledger/${accountId}`, query, {
    from: window.from,
    to: window.to,
    branch_id: branch.dropped ? requested.branchId : branch.branchId,
    fiscal_period_id: null,
  });
  if (canonical !== null) redirect(canonical);

  const branchName =
    branch.branchId === null
      ? null
      : (context.branchOptions.find((option) => option.value === branch.branchId)?.label ?? null);
  const branchLabel = branch.branchId === null ? 'All branches' : (branchName ?? 'This branch');
  const notes = reportNotes({
    scope: context.scope,
    branchId: branch.branchId,
    branchName,
    dropped: branch.dropped,
  });
  const fields = ledgerFields(context);

  const problem = windowProblem(window.from, window.to);
  if (problem !== null) {
    return (
      <>
        {header}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={context.timeZone} resultLabel="No ledger read" fields={fields} />
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>
            </Box>
          </Paper>
        </ListNavigationProvider>
      </>
    );
  }

  // The account's name needs no ledger page, so it reads alongside the ledger (S6-4). Its failures
  // are settled by readAccountLabel itself; the handler only keeps an unawaited rejection quiet.
  const accountLabelRead = readAccountLabel(context, accountId, window, branch.branchId);
  accountLabelRead.catch(() => undefined);

  // The first attempt; a cursor the platform refuses shows page one with its note (R7).
  const readQuery = {
    accountId,
    from: window.from,
    to: window.to,
    branchId: branch.branchId,
    size: requested.size,
  };
  let cursor: string | null = requested.cursor;
  let note: CursorNote | null = requested.malformed ? 'malformed' : null;
  let result = await load(getAccountLedger({ ...readQuery, cursor }));
  if (!result.ok && cursor !== null) {
    const refusal = ledgerCursorRefusal(result.problem.code);
    if (refusal !== null) {
      note = refusal;
      cursor = null;
      result = await load(getAccountLedger({ ...readQuery, cursor }));
    }
  }

  if (!result.ok) {
    if (isAccountNotFound(result.problem.code)) notFound();
    const named = reportProblem(result.problem.code, { periodScoped: false });
    if (named === null) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={result.problem} />
          </Paper>
        </>
      );
    }
    if (named.kind === 'forbidden') {
      return (
        <>
          {header}
          <Paper>
            <ForbiddenState description={named.message} />
          </Paper>
        </>
      );
    }
    return (
      <>
        {header}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={context.timeZone} resultLabel="No ledger read" fields={fields} />
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              <Alert severity="warning">{named.message}</Alert>
            </Box>
          </Paper>
        </ListNavigationProvider>
      </>
    );
  }

  const page = result.value;
  const [accountLabel, branchNames] = await Promise.all([
    accountLabelRead,
    resolveBranchNames(
      page.movements.flatMap((movement) => (movement.branchId === null ? [] : [movement.branchId])),
      context.profile,
    ),
  ]);
  const noteTexts = [note === null ? null : CURSOR_NOTES[note], ...notes].filter(
    (text): text is string => text !== null,
  );
  const count = page.movements.length;

  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={`Ledger of ${accountLabel}`}
        description={DESCRIPTION}
        actions={
          <Link component={NextLink} href="/accounting/reports" underline="hover">
            Back to reports
          </Link>
        }
      />
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
        {`${formatBusinessDate(page.fromDate, 'short')} to ${formatBusinessDate(page.toDate, 'short')} · ${branchLabel}`}
      </Typography>
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={context.timeZone}
            resultLabel={`${count} ${count === 1 ? 'movement' : 'movements'} on this page`}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {noteTexts.length > 0 && (
              <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3 }}>
                {noteTexts.map((text) => (
                  <Alert key={text} severity="info" role="note">
                    {text}
                  </Alert>
                ))}
              </Box>
            )}
            <LedgerTable
              page={page}
              firstPage={cursor === null}
              accountLabel={accountLabel}
              branchNames={branchNames}
              linkEntries={canReadPostedJournals(context.holder)}
            />
            <CursorPaginationBar
              nextCursor={page.nextCursor}
              shown={count}
              defaultSize={DEFAULT_LEDGER_PAGE_SIZE}
              restart={note !== null}
              withoutTrail
            />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}

/** The toolbar's fields (R5): From and To clear the cursor and trail, as does the branch. */
function ledgerFields(context: Extract<ReportContext, { kind: 'ready' }>): ToolbarField[] {
  return [
    { kind: 'date', name: 'from', label: 'From', clears: ['cursor', 'trail'] },
    { kind: 'date', name: 'to', label: 'To', clears: ['cursor', 'trail'] },
    {
      kind: 'select',
      name: 'branch_id',
      label: 'Branch',
      options: context.branchOptions,
      clears: ['cursor', 'trail'],
      // A scoped reader has no "all" choice (R3).
      ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
    },
  ];
}

/**
 * The account's name for the heading (R8): the chart record when the reader may see the chart
 * tenant-wide, else the account's node in a roll-up rooted at it over the ledger's window and
 * branch, else its short id.
 */
async function readAccountLabel(
  context: Extract<ReportContext, { kind: 'ready' }>,
  accountId: string,
  window: { from: string; to: string },
  branchId: string | null,
): Promise<string> {
  if (canTenantWide(context.holder, 'gl_account.view')) {
    const account = await load(getGlAccount(accountId));
    if (account.ok) return `${account.value.code} ${account.value.name}`;
  } else {
    const rollup = await load(
      getAccountRollup({ from: window.from, to: window.to }, branchId, accountId),
    );
    const node = rollup.ok
      ? rollup.value.items.find((item) => item.accountId === accountId)
      : undefined;
    if (node !== undefined) return `${node.accountCode} ${node.accountName}`;
  }
  return `account ${shortId(accountId)}`;
}
