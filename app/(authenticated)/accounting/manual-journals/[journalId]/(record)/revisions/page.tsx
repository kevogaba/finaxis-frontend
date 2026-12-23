import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import {
  journalLineAccountNames,
  readFunctionalCurrency,
} from '@/modules/accounting/journals/account-options';
import { JournalLinesTable } from '@/modules/accounting/journals/components/journal-lines-table';
import {
  JournalRevisions,
  type RevisionView,
} from '@/modules/accounting/journals/components/journal-revisions';
import type { ManualJournalRevision } from '@/modules/accounting/journals/journal-contract';
import { parseRevisionsQuery } from '@/modules/accounting/journals/journal-query';
import {
  isRevisionPageInvalid,
  listManualJournalRevisions,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';

const NOTE_NO_CHART = 'Account names need access to the chart of accounts.';
const NOT_EDITED = 'This journal has not been edited since it was created.';

interface RevisionsPageProps {
  params: Promise<{ journalId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function dateItem(value: string | null, label: string): DescriptionItem {
  return {
    label,
    value: value === null ? 'Not set' : formatBusinessDate(value, 'short'),
  };
}

/** One revision's header facts, as the journal's Details tab shows them. */
function revisionHeader(revision: ManualJournalRevision, branchLabel: string): ReactNode {
  const items: DescriptionItem[] = [
    { label: 'Title', value: revision.title },
    { label: 'Reason', value: revision.narrative || '—' },
    { label: 'External reference', value: revision.externalReference ?? '—' },
    { label: 'Branch', value: branchLabel },
    dateItem(revision.transactionDate, 'Transaction date'),
    dateItem(revision.valueDate, 'Value date'),
    dateItem(revision.postingDate, 'Posting date'),
  ];
  return <DescriptionList items={items} />;
}

/**
 * The revisions tab: each amendment oldest first, with its header and lines, paged by offset. A
 * page past the end goes to the last page, and a page the backend refuses goes to the tab itself.
 */
export default async function ManualJournalRevisionsPage({
  params,
  searchParams,
}: RevisionsPageProps) {
  const { journalId } = await params;
  if (!UUID_PATTERN.test(journalId)) notFound();
  const base = `/accounting/manual-journals/${journalId}/revisions`;

  const requested = parseRevisionsQuery(toSearchParams(await searchParams));
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  // The layout has already gated the record for a resolved holder.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  const result = await load(listManualJournalRevisions(journalId, requested));
  if (!result.ok && isRevisionPageInvalid(result.problem.code)) redirect(base);
  if (!result.ok) {
    return (
      <SectionCard title="Revisions">
        <ErrorState problem={result.problem} />
      </SectionCard>
    );
  }

  const lastPage = lastPageIfPastEnd(result.value.page);
  if (lastPage !== null) {
    redirect(`${base}${toQueryString({ page: lastPage, size: requested.size })}`);
  }

  const revisions = result.value.items;
  const holdsChart = canTenantWide(holder, 'gl_account.view');
  const { accounts, index: indexed } = await journalLineAccountNames(
    holder,
    revisions.flatMap((revision) => revision.lines.map((line) => line.accountId)),
  );
  const functionalCurrency = await readFunctionalCurrency(holder, indexed);
  const branchNames = await resolveBranchNames(
    revisions.flatMap((revision) => (revision.branchId === null ? [] : [revision.branchId])),
    selected.profile,
  );

  const views: RevisionView[] = revisions.map((revision) => {
    const branchLabel =
      revision.branchId === null
        ? 'All branches'
        : (branchNames.get(revision.branchId) ?? `Branch ${shortId(revision.branchId)}`);
    const { date, time } = formatInstant(revision.amendedAt, timeZone);
    return {
      key: String(revision.revisionNumber),
      number: revision.revisionNumber,
      amendedAt: `${date} ${time}`,
      amendedBy: revision.amendedBy,
      header: revisionHeader(revision, branchLabel),
      lines: (
        <JournalLinesTable
          lines={revision.lines}
          accounts={accounts}
          functionalCurrency={functionalCurrency}
          note={holdsChart ? undefined : NOTE_NO_CHART}
        />
      ),
    };
  });

  if (revisions.length === 0) {
    return (
      <SectionCard title="Revisions">
        <Typography variant="body2" sx={{ p: 4.5, color: 'text.secondary' }}>
          {NOT_EDITED}
        </Typography>
      </SectionCard>
    );
  }

  return (
    <ListNavigationProvider>
      <SectionCard title="Revisions">
        <ListNavigationProgress />
        <ListBusyRegion>
          <Box sx={{ p: 3 }}>
            <JournalRevisions revisions={views} callerUserId={selected.profile.user_id} />
          </Box>
          <TablePaginationBar page={result.value.page} />
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
