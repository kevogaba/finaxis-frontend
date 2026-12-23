import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load, type Loaded } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { GlAccount } from '../chart/chart-contract';
import {
  getChartIndex,
  readFunctionalCurrency,
  resolveJournalAccounts,
} from '../journals/account-options';
import { listMappingSets } from '../mapping-sets/mapping-service';
import { toLegAccount, type LegAccount } from './leg-accounts';
import {
  postingRulePageSchema,
  postingRuleSchema,
  ruleVersionSchema,
  versionSummaryPageSchema,
} from './posting-rule-contract';
import type { PostingRulesQuery } from './posting-rule-query';

const RULES = '/api/v1/accounting/posting-rules';
const VERSIONS = '/api/v1/accounting/posting-rule-versions';
/** The platform's most legs in one version, so every account of a version resolves. */
const MAX_LEGS = 50;

/** One keyset page of rules, by code. */
export function listPostingRules(query: Pick<PostingRulesQuery, 'cursor' | 'size' | 'eventCode'>) {
  return apiGet(
    `${RULES}${toQueryString({
      event_code: query.eventCode ?? undefined,
      cursor: query.cursor ?? undefined,
      size: query.size,
    })}`,
    postingRulePageSchema,
  );
}

/** One read per request. A malformed id rejects. */
export const getPostingRule = cache(async (ruleId: string) => {
  const id = uuidSchema.parse(ruleId);
  return await apiGet(`${RULES}/${id}`, postingRuleSchema);
});

/** One keyset page of a rule's versions, newest first. */
export async function listRuleVersions(
  ruleId: string,
  query: { cursor: string | null; size: number },
) {
  const id = uuidSchema.parse(ruleId);
  return await apiGet(
    `${RULES}/${id}/versions${toQueryString({ cursor: query.cursor ?? undefined, size: query.size })}`,
    versionSummaryPageSchema,
  );
}

/** One read per request: a version with its legs. */
export const getRuleVersion = cache(async (versionId: string) => {
  const id = uuidSchema.parse(versionId);
  return await apiGet(`${VERSIONS}/${id}`, ruleVersionSchema);
});

/** The accounts a version's legs name, by id. A failed read leaves the id out, and the page shows a
 * short id. */
export async function ruleAccounts(
  ids: readonly string[],
): Promise<ReadonlyMap<string, GlAccount>> {
  if (ids.length === 0) return new Map();
  const index = await load(getChartIndex());
  return resolveJournalAccounts(ids, index.ok ? index.value : null, MAX_LEGS);
}

export interface LegAccountOptions {
  accounts: LegAccount[];
  /** The chart has more accounts than the picker reads. */
  truncated: boolean;
  /** This person can't view the chart, so there is nothing to choose from. */
  hidden: boolean;
}

/** The leg form's accounts, by code: every active, postable one, and each account in `current`
 * whatever its state, so an edited version still shows what it holds. Writing a version doesn't need
 * the chart's view, so without it the form opens with no accounts. */
export async function legAccountOptions(
  holder: PermissionHolder,
  current: readonly string[],
): Promise<Loaded<LegAccountOptions>> {
  if (!canTenantWide(holder, 'gl_account.view')) {
    return { ok: true, value: { accounts: [], truncated: false, hidden: true } };
  }
  const index = await load(getChartIndex());
  if (!index.ok) return index;
  const held = await resolveJournalAccounts(current, index.value, MAX_LEGS);
  const accounts = new Map(
    [...index.value.accounts.values(), ...held.values()]
      .map(toLegAccount)
      .filter((account) => account.usable || held.has(account.id))
      .map((account) => [account.id, account]),
  );
  return {
    ok: true,
    value: {
      accounts: [...accounts.values()].sort((a, b) => (a.code < b.code ? -1 : 1)),
      truncated: index.value.truncated,
      hidden: false,
    },
  };
}

/** The organisation's own currency: from its settings, else the chart, else `null` (unknown). */
export async function ruleFunctionalCurrency(holder: PermissionHolder): Promise<string | null> {
  const index = canTenantWide(holder, 'gl_account.view') ? await load(getChartIndex()) : null;
  return readFunctionalCurrency(holder, index?.ok ? index.value : null);
}

export interface MappingSetOption {
  id: string;
  code: string;
  name: string;
}

export interface MappingSetOptions {
  sets: MappingSetOption[];
  truncated: boolean;
}

/** The approved mapping sets a version can be tried with: one page of 100, by code. `null` when they
 * can't be read. */
export async function approvedMappingSets(): Promise<MappingSetOptions | null> {
  const page = await load(listMappingSets({ page: 0, size: 100, status: 'APPROVED' }));
  if (!page.ok) return null;
  return {
    sets: page.value.items.map(({ id, code, name }) => ({ id, code, name })),
    truncated: page.value.page.totalItems > page.value.items.length,
  };
}
