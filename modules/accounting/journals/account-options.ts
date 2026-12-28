import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';
import { WHOLE_CHART } from '@/modules/accounting/chart/chart-query';
import { getGlAccount, listGlAccounts } from '@/modules/accounting/chart/chart-service';
import { settingSchema } from '@/modules/administration/settings/settings-contract';
import type { ManualJournalLine } from './journal-contract';

/**
 * The bounded chart read behind the manual journal's account picker and its name lookups (AG-8, R6).
 * It is a picker's option set, not a list: at most `ACCOUNT_OPTION_PAGE_CEILING` pages of
 * `ACCOUNT_OPTION_PAGE_SIZE`, one scan per request. A chart above that says so.
 */
export const ACCOUNT_OPTION_PAGE_SIZE = 100;
export const ACCOUNT_OPTION_PAGE_CEILING = 5;
/** Missing accounts a journal record may look up one by one (R19). */
const NAME_LOOKUP_CEILING = 20;
/**
 * Missing accounts an edited draft may look up: the platform's line maximum (2 to 200 lines), so a
 * draft's every account resolves to an option. A bound the draft cannot exceed.
 */
export const DRAFT_ACCOUNT_CEILING = 200;

export interface ChartIndex {
  accounts: ReadonlyMap<string, GlAccount>;
  /** The last page read still had a `next_cursor`: the index holds the first accounts by code, not all. */
  truncated: boolean;
}

/**
 * One scan per request and ceiling: the wizard and the record share it. A failed read throws (settle
 * with `load`). The opening-balance editor passes a higher `pageCeiling`, as an opening may name any
 * account of the chart.
 */
export const getChartIndex = cache(async (pageCeiling?: number): Promise<ChartIndex> => {
  const ceiling = pageCeiling ?? ACCOUNT_OPTION_PAGE_CEILING;
  const accounts = new Map<string, GlAccount>();
  let cursor: string | null = null;
  for (let page = 0; page < ceiling; page += 1) {
    const result = await listGlAccounts({
      ...WHOLE_CHART,
      cursor,
      size: ACCOUNT_OPTION_PAGE_SIZE,
    });
    result.items.forEach((account) => {
      accounts.set(account.id, account);
    });
    cursor = result.nextCursor;
    if (cursor === null) return { accounts, truncated: false };
  }
  return { accounts, truncated: true };
});

/** Designated accounts only the ledger itself posts to; the platform refuses a manual line on one. */
const RESERVED: readonly string[] = ['FX_REVALUATION', 'RETAINED_EARNINGS', 'STATUTORY_RESERVE'];

/** Manual journals take an account that is active, postable, open to manual posting, not a control
 * account, and not reserved for the ledger (Assumption 4). */
export function isJournalPostable(account: GlAccount): boolean {
  return (
    account.status === 'ACTIVE' &&
    account.usage === 'POSTABLE' &&
    account.manualPostingAllowed &&
    !account.isControlAccount &&
    (account.designation === null || !RESERVED.includes(account.designation))
  );
}

export interface AccountOption {
  id: string;
  code: string;
  name: string;
  currencyCode: string;
  /** A line on a foreign monetary account may settle at its carrying value. */
  isMonetary: boolean;
  /** `false` for an account a saved line names that the picker does not offer for new lines. */
  available: boolean;
}

type OptionFacts = Omit<AccountOption, 'available'>;

/**
 * An account for each of a draft's lines: the one read, else what the line itself says of it, so a
 * failed read never leaves a line without its account. Whether that account is monetary is known only
 * from a line that settles at the carrying value.
 */
export function draftLineAccounts(
  lines: readonly ManualJournalLine[],
  read: ReadonlyMap<string, GlAccount>,
): OptionFacts[] {
  const accounts = new Map<string, OptionFacts>(read);
  lines.forEach((line) => {
    if (read.has(line.accountId)) return;
    accounts.set(line.accountId, {
      id: line.accountId,
      code: line.accountCode,
      name: line.accountName,
      currencyCode: line.currencyCode,
      isMonetary: line.settlesAtCarrying || accounts.get(line.accountId)?.isMonetary === true,
    });
  });
  return [...accounts.values()];
}

/**
 * The picker's options: the postable accounts by code, then each extra account the option set does
 * not hold, marked unavailable so an edited line still shows its account (R6).
 */
export function journalAccountOptions(
  index: ChartIndex,
  extra: readonly OptionFacts[] = [],
): AccountOption[] {
  const postable = [...index.accounts.values()].filter(isJournalPostable);
  const offered = new Set(postable.map((account) => account.id));
  const toOption = (account: OptionFacts, available: boolean): AccountOption => ({
    id: account.id,
    code: account.code,
    name: account.name,
    currencyCode: account.currencyCode,
    isMonetary: account.isMonetary,
    available,
  });
  // Codes are unique and the chart pages in code order, so a plain comparison matches the backend.
  const options = postable
    .sort((a, b) => (a.code < b.code ? -1 : 1))
    .map((account) => toOption(account, true));
  const unavailable = extra
    .filter((account) => !offered.has(account.id))
    .map((account) => toOption(account, false));
  return [...options, ...unavailable];
}

/**
 * The functional currency from the chart (R8's derivation): the platform holds profit-and-loss
 * accounts in the functional currency, so the first income or expense account names it. `null` when
 * the chart holds neither.
 */
export function functionalCurrencyFrom(index: ChartIndex): string | null {
  for (const account of index.accounts.values()) {
    if (account.accountClass === 'INCOME' || account.accountClass === 'EXPENSE') {
      return account.currencyCode;
    }
  }
  return null;
}

/**
 * The organisation's functional currency (R8): the `base_currency` setting when the holder may read
 * settings tenant-wide, else the chart's derivation, else `null` (unknown). A failed read falls back.
 * A page that has no other use for the chart asks for it `when needed`.
 */
export async function readFunctionalCurrency(
  holder: PermissionHolder,
  index: ChartIndex | null | 'when needed',
): Promise<string | null> {
  if (canTenantWide(holder, 'settings.view')) {
    const read = await load(apiGet('/api/v1/tenant/settings/base_currency', settingSchema));
    if (read.ok && read.value.value) return read.value.value;
  }
  if (index !== 'when needed') return index === null ? null : functionalCurrencyFrom(index);
  if (!canTenantWide(holder, 'gl_account.view')) return null;
  const chart = await load(getChartIndex());
  return chart.ok ? functionalCurrencyFrom(chart.value) : null;
}

/**
 * The code and name of each account that lines naming only its id refer to (an opening batch, an
 * appropriation, a revaluation), read only where the holder may read the chart tenant-wide. `index` is the chart index this request read,
 * which the functional currency reads too; `null` without the chart.
 */
export async function journalLineAccountNames(
  holder: PermissionHolder,
  ids: readonly string[],
): Promise<{ accounts: Record<string, { code: string; name: string }>; index: ChartIndex | null }> {
  if (!canTenantWide(holder, 'gl_account.view')) return { accounts: {}, index: null };
  const read = await load(getChartIndex());
  const index = read.ok ? read.value : null;
  const found = await resolveJournalAccounts(ids, index);
  const accounts = Object.fromEntries(
    [...found].map(([id, account]) => [id, { code: account.code, name: account.name }]),
  );
  return { accounts, index };
}

/** The distinct ids the index does not hold, in order of first use. */
export function unindexedAccountIds(ids: readonly string[], index: ChartIndex | null): string[] {
  return [...new Set(ids)].filter((id) => !index?.accounts.has(id));
}

/**
 * The accounts a journal's lines name (R19): index hits first, then `getGlAccount` for at most
 * `ceiling` distinct ids the index lacks, in parallel. A failed read is skipped; the caller shows a
 * short id, or says the account is not listed.
 */
export async function resolveJournalAccounts(
  ids: readonly string[],
  index: ChartIndex | null,
  ceiling: number = NAME_LOOKUP_CEILING,
): Promise<ReadonlyMap<string, GlAccount>> {
  const resolved = new Map<string, GlAccount>();
  [...new Set(ids)].forEach((id) => {
    const hit = index?.accounts.get(id);
    if (hit) resolved.set(id, hit);
  });
  const lookups = await Promise.all(
    unindexedAccountIds(ids, index)
      .slice(0, ceiling)
      .map((id) => load(getGlAccount(id))),
  );
  lookups.forEach((result) => {
    if (result.ok) resolved.set(result.value.id, result.value);
  });
  return resolved;
}
