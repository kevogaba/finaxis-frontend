import 'server-only';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { listPostedJournals, getJournalLineage } from '../posted-journals/posted-service';
import type { PostedJournalSummary } from '../posted-journals/posted-contract';
import type { OpeningBatch } from './opening-contract';

/** One page of the opening date's journals, and at most this many lineages, are read. */
const SEARCH_SIZE = 100;
const LINEAGE_CEILING = 20;

export interface OpeningJournals {
  posted: readonly PostedJournalSummary[];
  reversals: readonly PostedJournalSummary[];
  /** Not every journal could be looked at, so there may be more than these. */
  partial: boolean;
}

/**
 * The journals a posted batch made. The platform names them only in the approve and reverse
 * responses, so they are found again: the journals dated the opening date, kept when they are
 * opening journals whose posting request is the batch's own, and the reversals that name one of
 * those. A named paging exception (AGENTS.md): a bounded lookup, linked to the full dated list.
 */
export async function findOpeningJournals(
  batch: Pick<OpeningBatch, 'openingDate' | 'postingRequestId'>,
): Promise<OpeningJournals> {
  const date = fromWireDate(batch.openingDate);
  const page = await listPostedJournals({
    from: date,
    to: date,
    branchId: null,
    cursor: null,
    size: SEARCH_SIZE,
  });
  const openings = page.items.filter((journal) => journal.entryType === 'OPENING');
  const judged = openings.slice(0, LINEAGE_CEILING);
  const lineages = await Promise.all(judged.map((journal) => getJournalLineage(journal.id)));
  const posted = judged.filter(
    (_journal, index) => lineages[index]?.postingRequest.id === batch.postingRequestId,
  );
  const ids = new Set(posted.map((journal) => journal.id));
  return {
    posted,
    reversals: page.items.filter(
      (journal) =>
        journal.reversesJournalEntryId !== null && ids.has(journal.reversesJournalEntryId),
    ),
    partial: page.nextCursor !== null || openings.length > judged.length,
  };
}
