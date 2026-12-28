import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { MANUAL_JOURNAL_STATUSES } from '@/modules/accounting/reference-data';
import { ManualJournalsTable } from '@/modules/accounting/journals/components/manual-journals-table';
import {
  DEFAULT_JOURNAL_PAGE_SIZE,
  parseJournalsQuery,
  type JournalsQuery,
} from '@/modules/accounting/journals/journal-query';
import {
  canReadManualJournals,
  canWriteJournals,
} from '@/modules/accounting/journals/journal-rules';
import {
  listManualJournals,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';
import { postedBranchOptions } from '@/modules/accounting/posted-journals/posted-service';

export const metadata: Metadata = { title: 'Manual journals' };

const EYEBROW = accountingWorkspace.name;
const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const NOTE_INVERTED = 'The end date is before the start date, so the dates are ignored.';
const NOTE_DATES = 'A date filter hides drafts that have no posting date.';
const NOTE_BRANCH_ONLY =
  'Manual journals need access across the organisation. Your access is limited to some branches.';

const NEW_JOURNAL_HREF = '/accounting/manual-journals/new';
const DESCRIPTION =
  'Hand-written journal entries, newest first: drafts, those waiting for approval, posted and cancelled.';

interface JournalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The manual journals, newest first, one cursor page at a time. The list is tenant-wide (R1): a
 * holder of `journal.view` only at some branches sees the forbidden state. The layout has already
 * gated the workspace.
 */
export default async function ManualJournalsPage({ searchParams }: JournalsPageProps) {
  const requested = parseJournalsQuery(toSearchParams(await searchParams));
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  if (!resolved || !canReadManualJournals(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Manual journals" description={DESCRIPTION} />
        <Paper>
          <ForbiddenState description={NOTE_BRANCH_ONLY} />
        </Paper>
      </>
    );
  }

  const canWrite = canWriteJournals(holder);
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title="Manual journals"
      description={DESCRIPTION}
      actions={
        canWrite && (
          <HeaderActions
            subject="manual journals"
            primary={{ id: 'new', label: 'New journal', href: NEW_JOURNAL_HREF }}
          />
        )
      }
    />
  );

  // A malformed trail is dropped whole, so the first page is read with the same filter and size.
  let query: JournalsQuery = requested.malformed
    ? { ...requested, cursor: null, trail: [] }
    : requested;
  let note = requested.malformed;
  // A manual journal is read tenant-wide, so every branch of the institution is offered.
  const branchOptionsRead = postedBranchOptions(
    { tenantWide: true, branchIds: [] },
    resolved.profile,
  );
  let result = await load(listManualJournals(query));
  // The backend refuses a cursor it cannot read (400 invalid_parameter): show the first page.
  if (!result.ok && query.cursor !== null && result.problem.code === 'invalid_parameter') {
    note = true;
    query = { ...query, cursor: null, trail: [] };
    result = await load(listManualJournals(query));
  }

  if (!result.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const { items: journals, nextCursor } = result.value;
  const branchIds = journals.flatMap((journal) =>
    journal.branchId === null ? [] : [journal.branchId],
  );
  const [branchNames, branchOptions] = await Promise.all([
    resolveBranchNames(branchIds, resolved.profile),
    branchOptionsRead,
  ]);
  const onFirstPage = query.cursor === null;
  const endOfList = journals.length === 0 && !onFirstPage;
  const noJournalsAtAll = journals.length === 0 && onFirstPage;
  const filtered = [query.status, query.branchId, query.search, query.from, query.to].some(
    (filter) => filter !== null,
  );
  const dated = query.from !== null || query.to !== null;

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${journals.length} ${journals.length === 1 ? 'journal' : 'journals'} on this page`}
            fields={[
              {
                kind: 'search',
                name: 'q',
                label: 'Search',
                placeholder: 'Title, or start of a reference',
                clears: ['cursor', 'trail'],
              },
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: MANUAL_JOURNAL_STATUSES,
                // A new filter starts from the first page, never from a cursor of the old one.
                clears: ['cursor', 'trail'],
              },
              {
                kind: 'select',
                name: 'branch_id',
                label: 'Branch',
                allLabel: 'Every branch',
                options: withAppliedBranch(branchOptions, query.branchId),
                clears: ['cursor', 'trail'],
              },
              {
                kind: 'date',
                name: 'from',
                label: 'Posting date from',
                clears: ['cursor', 'trail'],
              },
              {
                kind: 'date',
                name: 'to',
                label: 'Posting date to',
                clears: ['cursor', 'trail'],
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {(note || query.rangeInverted || dated) && (
              <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3 }}>
                {note && (
                  <Alert severity="info" role="note">
                    {NOTE_INVALID_CURSOR}
                  </Alert>
                )}
                {requested.rangeInverted && (
                  <Alert severity="info" role="note">
                    {NOTE_INVERTED}
                  </Alert>
                )}
                {dated && (
                  <Alert severity="info" role="note">
                    {NOTE_DATES}
                  </Alert>
                )}
              </Box>
            )}
            {journals.length > 0 && (
              <ManualJournalsTable journals={journals} branchNames={branchNames} />
            )}
            {endOfList && (
              <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  No more journals.
                </Typography>
              </Box>
            )}
            {noJournalsAtAll && (
              <EmptyState
                title={filtered ? 'No journals match these filters.' : 'No manual journals yet'}
                description={
                  filtered
                    ? 'Clear the filters to see every journal.'
                    : 'Hand-written journal entries appear here once they are created.'
                }
                action={
                  !filtered &&
                  canWrite && (
                    <Button component={NextLink} href={NEW_JOURNAL_HREF} variant="contained">
                      New journal
                    </Button>
                  )
                }
              />
            )}
            {!noJournalsAtAll && (
              <CursorPaginationBar
                nextCursor={nextCursor}
                shown={journals.length}
                defaultSize={DEFAULT_JOURNAL_PAGE_SIZE}
                restart={note}
              />
            )}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
