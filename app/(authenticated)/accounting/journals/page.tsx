import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { PostedJournalsTable } from '@/modules/accounting/posted-journals/components/posted-journals-table';
import { JournalNumberJump } from '@/modules/accounting/posted-journals/components/journal-number-jump';
import {
  DEFAULT_POSTED_PAGE_SIZE,
  completeWindow,
  parsePostedJournalsQuery,
  referenceDate,
  windowProblem,
} from '@/modules/accounting/posted-journals/posted-query';
import {
  canReadPostedJournals,
  postedJournalScope,
} from '@/modules/accounting/posted-journals/posted-rules';
import {
  listPostedJournals,
  postedBranchOptions,
} from '@/modules/accounting/posted-journals/posted-service';
import { JOURNAL_ENTRY_TYPES } from '@/modules/accounting/reference-data';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Posted journals' };

const EYEBROW = accountingWorkspace.name;
const DESCRIPTION =
  'Journals posted to the ledger, newest first, in a date window of up to 366 days.';
const FORBIDDEN_DESCRIPTION = 'Posted journals need the journal view permission.';
const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const NOTE_BRANCH_DROPPED = "That branch isn't in your branch list, so every branch is shown.";
const NOTE_SCOPED =
  "You can see the journals of your branches only. Institution-level journals and other branches' journals aren't listed.";
const NOTE_INVERTED = 'The end date is before the start date. Change the dates to search.';
const NOTE_TOO_WIDE = 'A search covers at most 366 days. Narrow the dates.';

/**
 * The server's own window refusals, shown as the window sentences when they ever arrive (R11). The
 * same sentences the client's own checks show, so a refusal reads the same as a local one.
 */
const SERVER_WINDOW_MESSAGES: Readonly<Record<string, string>> = {
  'accounting.report_range_invalid': NOTE_INVERTED,
  'accounting.report_range_too_wide': NOTE_TOO_WIDE,
};

interface PostedJournalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The posted journals, newest first, one keyset page at a time, inside a required date window
 * (R10). A URL without both ends, or with a branch the reader cannot see, is redirected to its
 * canonical form; a window the platform would refuse is named and never sent (R11).
 */
export default async function PostedJournalsPage({ searchParams }: PostedJournalsPageProps) {
  const params = toSearchParams(await searchParams);
  const requested = parsePostedJournalsQuery(params);
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  if (!resolved || !canReadPostedJournals(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Posted journals" description={DESCRIPTION} />
        <Paper>
          <ForbiddenState description={FORBIDDEN_DESCRIPTION} />
        </Paper>
      </>
    );
  }

  const scope = postedJournalScope(holder);
  const [branchOptions, businessDate] = await Promise.all([
    postedBranchOptions(scope, resolved.profile),
    load(getBusinessDate()),
  ]);
  const reference = referenceDate(businessDate.ok ? businessDate.value.date : null, timeZone);
  const window = completeWindow(requested.from, requested.to, reference);

  // The branch the reader may filter by: a tenant-wide reader's valid choice, or a scoped
  // reader's own branch (the selected one, else the first by name) when the URL's is not theirs.
  const offered = new Set(branchOptions.map((option) => option.value));
  const selectedBranchId = resolved.profile.selected_branch?.id ?? null;
  const branchId = scope.tenantWide
    ? requested.branchId !== null && offered.has(requested.branchId)
      ? requested.branchId
      : null
    : requested.branchId !== null && offered.has(requested.branchId)
      ? requested.branchId
      : selectedBranchId !== null && offered.has(selectedBranchId)
        ? selectedBranchId
        : (branchOptions[0]?.value ?? null);

  // R10: a missing end, or a branch the reader cannot filter by, is redirected to the canonical
  // URL. The window's cursor and trail go only when the window or the branch changed.
  const windowChanged = requested.from !== window.from || requested.to !== window.to;
  // Compared with the raw value, so an uppercase id is rewritten to its canonical form.
  const branchChanged = !scope.tenantWide && branchId !== params.get('branch_id');
  // A tenant-wide reader's unknown branch is dropped from the search, which widens the result set
  // to every branch: the cursor and trail of the branch-specific set no longer apply. The unknown
  // id stays in the URL so the page can still say it was dropped.
  const staleCursor =
    scope.tenantWide &&
    requested.branchId !== null &&
    branchId === null &&
    (params.has('cursor') || params.has('trail'));
  if (windowChanged || branchChanged || staleCursor) {
    const next = new URLSearchParams(params);
    next.set('from', window.from);
    next.set('to', window.to);
    if (windowChanged || branchChanged) {
      if (branchId === null) next.delete('branch_id');
      else next.set('branch_id', branchId);
    }
    next.delete('cursor');
    next.delete('trail');
    redirect(`/accounting/journals?${next.toString()}`);
  }

  const droppedBranch = scope.tenantWide && requested.branchId !== null && branchId === null;
  const problem = windowProblem(window.from, window.to);
  const fields: ToolbarField[] = [
    { kind: 'date', name: 'from', label: 'Posted from', clears: ['cursor', 'trail'] },
    { kind: 'date', name: 'to', label: 'Posted to', clears: ['cursor', 'trail'] },
    {
      kind: 'select',
      name: 'branch_id',
      label: 'Branch',
      options: branchOptions,
      clears: ['cursor', 'trail'],
      // A scoped reader has no "all" choice: only its own branches are listed (R12).
      ...(scope.tenantWide ? { allLabel: 'All branches' } : {}),
    },
    {
      kind: 'select',
      name: 'entry_type',
      label: 'Type',
      allLabel: 'All types',
      options: JOURNAL_ENTRY_TYPES,
      clears: ['cursor', 'trail'],
    },
  ];
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title="Posted journals"
      description={DESCRIPTION}
      actions={<JournalNumberJump />}
    />
  );

  if (problem !== null) {
    return (
      <>
        {header}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={timeZone} resultLabel="No search run" fields={fields} />
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              <Alert severity="warning">
                {problem === 'inverted' ? NOTE_INVERTED : NOTE_TOO_WIDE}
              </Alert>
            </Box>
          </Paper>
        </ListNavigationProvider>
      </>
    );
  }

  // The first attempt; a cursor the platform refuses (400 invalid_parameter) falls back to page one.
  const query = {
    from: window.from,
    to: window.to,
    branchId,
    entryType: requested.entryType,
    cursor: requested.cursor,
    size: requested.size,
  };
  let note = requested.malformed;
  let result = await load(listPostedJournals(query));
  if (!result.ok && query.cursor !== null && result.problem.code === 'invalid_parameter') {
    note = true;
    result = await load(listPostedJournals({ ...query, cursor: null }));
  }

  if (!result.ok) {
    const windowMessage = SERVER_WINDOW_MESSAGES[result.problem.code ?? ''];
    if (windowMessage === undefined) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={result.problem} />
          </Paper>
        </>
      );
    }
    return (
      <>
        {header}
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar timeZone={timeZone} resultLabel="No search run" fields={fields} />
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              <Alert severity="warning">{windowMessage}</Alert>
            </Box>
          </Paper>
        </ListNavigationProvider>
      </>
    );
  }

  const { items: journals, nextCursor } = result.value;
  const branchNames = await resolveBranchNames(
    journals.flatMap((journal) => (journal.branchId === null ? [] : [journal.branchId])),
    resolved.profile,
  );
  const onFirstPage = query.cursor === null;
  const endOfList = journals.length === 0 && !onFirstPage;
  const noJournalsAtAll = journals.length === 0 && onFirstPage;
  const notes = [
    note ? NOTE_INVALID_CURSOR : null,
    droppedBranch ? NOTE_BRANCH_DROPPED : null,
    scope.tenantWide ? null : NOTE_SCOPED,
  ].filter((text): text is string => text !== null);

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${journals.length} ${journals.length === 1 ? 'journal' : 'journals'} on this page`}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {notes.length > 0 && (
              <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3 }}>
                {notes.map((text) => (
                  <Alert key={text} severity="info" role="note">
                    {text}
                  </Alert>
                ))}
              </Box>
            )}
            {journals.length > 0 && (
              <PostedJournalsTable journals={journals} branchNames={branchNames} />
            )}
            {endOfList && (
              <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  No more journals.
                </Typography>
              </Box>
            )}
            {noJournalsAtAll && (
              <Box sx={{ display: 'grid', justifyItems: 'center' }}>
                <EmptyState
                  title="No journals were posted in this window."
                  description="Widen the dates or change the filters."
                />
              </Box>
            )}
            {!noJournalsAtAll && (
              <CursorPaginationBar
                nextCursor={nextCursor}
                shown={journals.length}
                defaultSize={DEFAULT_POSTED_PAGE_SIZE}
                restart={note}
              />
            )}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
