import 'server-only';
import { cache } from 'react';
import { load, type Loaded } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { GlAccount } from '../chart/chart-contract';
import { getChartIndex, resolveJournalAccounts } from '../journals/account-options';
import { ACCOUNT_ROLES, toMappableAccount, type MappableAccount } from './account-roles';
import {
  mappingPageSchema,
  mappingSetPageSchema,
  mappingSetSchema,
  type Mapping,
} from './mapping-contract';
import type { MappingSetsQuery } from './mapping-query';

const MAPPING_SETS = '/api/v1/accounting/account-mapping-sets';

/** One page of mapping sets, by code. */
export function listMappingSets(query: MappingSetsQuery) {
  return apiGet(
    `${MAPPING_SETS}${toQueryString({ ...query, status: query.status ?? undefined })}`,
    mappingSetPageSchema,
  );
}

/** One read per request. A malformed id rejects. */
export const getMappingSet = cache(async (setId: string) => {
  const id = uuidSchema.parse(setId);
  return await apiGet(`${MAPPING_SETS}/${id}`, mappingSetSchema);
});

/** A set's accounts, in the platform's role order. A set has at most one per role, so one page of
 * the largest size holds them all. */
export async function listMappings(setId: string): Promise<readonly Mapping[]> {
  const id = uuidSchema.parse(setId);
  const page = await apiGet(`${MAPPING_SETS}/${id}/mappings?size=100`, mappingPageSchema);
  return page.items;
}

/** The accounts a set names, by id: the chart index first, then one read for each it lacks. A
 * failed read leaves the id out, and the page shows a short id. */
export async function mappedAccounts(ids: readonly string[]): Promise<Map<string, GlAccount>> {
  const index = await load(getChartIndex());
  return new Map(await resolveJournalAccounts(ids, index.ok ? index.value : null));
}

export interface MappingAccountOptions {
  accounts: MappableAccount[];
  /** The chart has more accounts than the picker reads. */
  truncated: boolean;
}

/**
 * The picker's accounts, by code: each one that can hold at least one role by status and usage, and
 * each account in `current` whatever its state, so an edited set still shows what it holds.
 */
export async function mappingAccountOptions(
  current: readonly string[],
): Promise<Loaded<MappingAccountOptions>> {
  const index = await load(getChartIndex());
  if (!index.ok) return index;
  const held = await resolveJournalAccounts(current, index.value, ACCOUNT_ROLES.length);
  const accounts = new Map(
    [...index.value.accounts.values(), ...held.values()]
      .map(toMappableAccount)
      .filter((account) => account.usable || held.has(account.id))
      .map((account) => [account.id, account]),
  );
  return {
    ok: true,
    value: {
      accounts: [...accounts.values()].sort((a, b) => (a.code < b.code ? -1 : 1)),
      truncated: index.value.truncated,
    },
  };
}
