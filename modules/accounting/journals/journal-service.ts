import 'server-only';
import { cache } from 'react';
import type { BackendProfile } from '@/auth/context.types';
import { toWireDate } from '@/lib/accounting/wire-date';
import { getBranchIndex } from '@/lib/api/lookups';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  journalPreviewSchema,
  manualJournalPageSchema,
  manualJournalRevisionPageSchema,
  manualJournalSchema,
} from './journal-contract';

export const MANUAL_JOURNALS = '/api/v1/accounting/manual-journals';

export interface ManualJournalsListQuery {
  cursor: string | null;
  size: number;
  status: string | null;
  branchId: string | null;
  search: string | null;
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  from: string | null;
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  to: string | null;
}

/** One keyset page of journals, newest first. Only the parameters that are set are sent. */
export function listManualJournals(query: ManualJournalsListQuery) {
  return apiGet(
    `${MANUAL_JOURNALS}${toQueryString({
      cursor: query.cursor === null ? undefined : uuidSchema.parse(query.cursor),
      size: query.size,
      status: query.status ?? undefined,
      branch_id: query.branchId === null ? undefined : uuidSchema.parse(query.branchId),
      q: query.search ?? undefined,
      from: query.from === null ? undefined : toWireDate(query.from),
      to: query.to === null ? undefined : toWireDate(query.to),
    })}`,
    manualJournalPageSchema,
  );
}

/** One read per request: the record, its tabs and the approval area share it. A malformed id rejects. */
export const getManualJournal = cache(async (journalId: string) => {
  const id = uuidSchema.parse(journalId);
  return await apiGet(`${MANUAL_JOURNALS}/${id}`, manualJournalSchema);
});

/** What a draft, or a journal waiting for approval, would post as the books stand. Posts nothing. */
export async function getJournalPreview(journalId: string) {
  const id = uuidSchema.parse(journalId);
  return await apiGet(`${MANUAL_JOURNALS}/${id}/preview`, journalPreviewSchema);
}

/** One offset page of a journal's revisions, oldest first. */
export async function listManualJournalRevisions(
  journalId: string,
  query: { page: number; size: number },
) {
  const id = uuidSchema.parse(journalId);
  return await apiGet(
    `${MANUAL_JOURNALS}/${id}/revisions${toQueryString(query)}`,
    manualJournalRevisionPageSchema,
  );
}

/** A journal that does not exist (or is not visible to the caller). */
export function isJournalNotFound(code: string | null): boolean {
  return code === 'accounting.manual_journal_not_found' || code === 'resource_not_found';
}

/** A revision `page` or `size` out of range (a hand-edited URL): the tab redirects. */
export function isRevisionPageInvalid(code: string | null): boolean {
  return code === 'accounting.history_page_invalid';
}

type ProfileBranches = Pick<BackendProfile, 'selected_branch' | 'branches'>;

/**
 * Branch names for the ids a journal names (R4 order): the profile's selected and assigned branches
 * first, then the branch index only for an id the profile does not hold. An id neither knows is
 * left out, and the caller shows a short id.
 */
export async function resolveBranchNames(
  ids: readonly string[],
  profile: ProfileBranches,
): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>();
  const known = [profile.selected_branch, ...profile.branches];
  known.forEach((branch) => {
    if (branch) names.set(branch.id, branch.name);
  });
  const missing = [...new Set(ids)].filter((id) => !names.has(id));
  if (missing.length === 0) return names;
  const index = await getBranchIndex();
  missing.forEach((id) => {
    const entry = index.get(id);
    if (entry) names.set(id, entry.name);
  });
  return names;
}
