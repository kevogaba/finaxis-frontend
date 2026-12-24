import 'server-only';
import { cache } from 'react';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { apiGet, apiGetFresh } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { PostedJournalSummary } from '../posted-journals/posted-contract';
import { getJournalLineage, listPostedJournals } from '../posted-journals/posted-service';
import {
  appropriationPageSchema,
  appropriationSchema,
  type Appropriation,
} from './appropriation-contract';
import { appropriationListQueryString, type AppropriationListQuery } from './appropriation-query';

export const APPROPRIATIONS = '/api/v1/accounting/surplus-appropriations';

/** One page of the posting date's journals, and at most this many lineages, are read. */
const SEARCH_SIZE = 100;
const LINEAGE_CEILING = 20;

/** One page of appropriations, newest first, without their lines. */
export async function listAppropriations(query: AppropriationListQuery) {
  return await apiGet(
    `${APPROPRIATIONS}${appropriationListQueryString(query)}`,
    appropriationPageSchema,
  );
}

/** One read afresh, for a check that must see a change made since the page's own read. */
export async function readAppropriation(appropriationId: string): Promise<Appropriation> {
  const id = uuidSchema.parse(appropriationId);
  return await apiGetFresh(`${APPROPRIATIONS}/${id}`, appropriationSchema);
}

/** One read per request: the record and its parts share it. A malformed id rejects. */
export const getAppropriation = cache(readAppropriation);

/**
 * The journal a posted appropriation made, or `null` when it isn't among those looked at. The
 * platform names it only in the approve response, so it is found again by its posting request, as
 * the opening balances' journals are: a named paging exception (AGENTS.md).
 */
export async function findAppropriationJournal(
  appropriation: Pick<Appropriation, 'postingDate' | 'postingRequestId'>,
): Promise<PostedJournalSummary | null> {
  const date = fromWireDate(appropriation.postingDate);
  const page = await listPostedJournals({
    from: date,
    to: date,
    branchId: null,
    cursor: null,
    size: SEARCH_SIZE,
  });
  const judged = page.items
    .filter((journal) => journal.entryType === 'APPROPRIATION')
    .slice(0, LINEAGE_CEILING);
  const lineages = await Promise.all(judged.map((journal) => getJournalLineage(journal.id)));
  return (
    judged.find(
      (_journal, index) => lineages[index]?.postingRequest.id === appropriation.postingRequestId,
    ) ?? null
  );
}

/** One that doesn't exist, or belongs to another organisation. */
export function isAppropriationNotFound(code: string | null): boolean {
  return code === 'accounting.appropriation_not_found' || code === 'resource_not_found';
}
