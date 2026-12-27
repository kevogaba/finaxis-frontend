import 'server-only';
import { cache } from 'react';
import { z } from 'zod';
import type { BackendProfile } from '@/auth/context.types';
import { toWireDate } from '@/lib/accounting/wire-date';
import { getBranchIndex } from '@/lib/api/lookups';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import {
  journalLineageSchema,
  postedJournalPageSchema,
  postedJournalSchema,
} from './posted-contract';
import { isJournalCursor } from './posted-query';

export const JOURNALS = '/api/v1/accounting/journals';

/** The most journals the lineage section names: reverses, reversed by, the reversal's source. */
export const MAX_JOURNAL_NUMBERS = 3;

/** An entry number the path can take: digits only, no leading zero, `Long` range (AG-1). */
const entryNumberSchema = z.string().regex(/^[1-9]\d{0,17}$/);

export interface PostedJournalsListQuery {
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  from: string;
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  to: string;
  branchId: string | null;
  entryType?: string | null;
  cursor: string | null;
  size: number;
}

/**
 * One keyset page of journals, newest first. The window is always sent; the filters and
 * `cursor` only when set. A cursor the platform could not have issued is dropped, never sent.
 */
export async function listPostedJournals(query: PostedJournalsListQuery) {
  const cursor = query.cursor !== null && isJournalCursor(query.cursor) ? query.cursor : undefined;
  return await apiGet(
    `${JOURNALS}${toQueryString({
      from: toWireDate(query.from),
      to: toWireDate(query.to),
      branch_id: query.branchId === null ? undefined : uuidSchema.parse(query.branchId),
      entry_type: query.entryType ?? undefined,
      cursor,
      size: query.size,
    })}`,
    postedJournalPageSchema,
  );
}

/** One read per request: the record and its lineage share it. A malformed id rejects. */
export const getPostedJournal = cache(async (journalId: string) => {
  const id = uuidSchema.parse(journalId);
  return await apiGet(`${JOURNALS}/${id}`, postedJournalSchema);
});

/** A journal by its gapless entry number (the number jump). A malformed number rejects. */
export async function getPostedJournalByNumber(entryNumber: string) {
  const number = entryNumberSchema.parse(entryNumber);
  return await apiGet(`${JOURNALS}/by-number/${number}`, postedJournalSchema);
}

/** The lineage of a journal, read once per request. A malformed id rejects. */
export const getJournalLineage = cache(async (journalId: string) => {
  const id = uuidSchema.parse(journalId);
  return await apiGet(`${JOURNALS}/${id}/lineage`, journalLineageSchema);
});

/** A journal that does not exist, or (for a tenant-wide reader) is not in the tenant. */
export function isPostedJournalNotFound(code: string | null): boolean {
  return code === 'accounting.journal_not_found' || code === 'resource_not_found';
}

/**
 * A branch-scoped reader asking for a journal outside its branches: the platform refuses with
 * `forbidden` rather than `not_found` (Assumption 1), so the page says so.
 */
export function isPostedJournalHidden(code: string | null): boolean {
  return code === 'forbidden';
}

export interface PostedBranchOption {
  value: string;
  label: string;
}

/** Who may see which branches' journals: the whole institution, or only these branch ids. */
export interface PostedJournalScope {
  tenantWide: boolean;
  branchIds: readonly string[];
}

type ProfileBranches = Pick<BackendProfile, 'selected_branch' | 'branches'>;

function byLabel(options: PostedBranchOption[]): readonly PostedBranchOption[] {
  return options.sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * The branch filter's options (R12). A tenant-wide reader gets every branch of the index merged
 * with the profile's branches. A scoped reader gets its own `branchIds` only, named, falling back to
 * a short id for one neither source knows.
 */
export async function postedBranchOptions(
  scope: PostedJournalScope,
  profile: ProfileBranches,
): Promise<readonly PostedBranchOption[]> {
  if (scope.tenantWide) {
    const index = await getBranchIndex();
    const labels = new Map<string, string>();
    index.forEach((entry, id) => labels.set(id, entry.name));
    [profile.selected_branch, ...profile.branches].forEach((branch) => {
      if (branch) labels.set(branch.id, branch.name);
    });
    return byLabel([...labels].map(([value, label]) => ({ value, label })));
  }
  const names = await resolveBranchNames(scope.branchIds, profile);
  return byLabel(
    scope.branchIds.map((id) => ({
      value: id,
      label: names.get(id) ?? `Branch ${shortId(id)}`,
    })),
  );
}

/**
 * The entry numbers of up to three linked journals (R17). A failed read is skipped: the lineage
 * shows a short id for it instead.
 */
export async function resolveJournalNumbers(
  ids: readonly (string | null)[],
): Promise<ReadonlyMap<string, string>> {
  const distinct = [...new Set(ids.filter((id): id is string => id !== null))].slice(
    0,
    MAX_JOURNAL_NUMBERS,
  );
  const loaded = await Promise.all(
    distinct.map(async (id) => ({ id, result: await load(getPostedJournal(id)) })),
  );
  const numbers = new Map<string, string>();
  loaded.forEach(({ id, result }) => {
    if (result.ok) numbers.set(id, result.value.entryNumber);
  });
  return numbers;
}
