import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';
import {
  getChartIndex,
  resolveJournalAccounts,
} from '@/modules/accounting/journals/account-options';
import type { OpeningAccountOption, OpeningBranchOption } from './opening-options';

/**
 * The editor's pickers, a named paging exception (AGENTS.md): at most 2,000 accounts by code, twenty
 * pages of 100, because an opening may name any account of the chart, and it says so when the chart
 * has more. Accounts the lines name beyond that are read one by one, up to `LOOKUP_CEILING`.
 */
const CHART_PAGES = 20;
const LOOKUP_CEILING = 100;

/** What a line may name (contract section 4): closed to manual posting is fine, inter-branch isn't. */
export function isOpeningAccount(account: GlAccount): boolean {
  return (
    account.status === 'ACTIVE' &&
    account.usage === 'POSTABLE' &&
    account.designation !== 'INTER_BRANCH'
  );
}

/** The accounts a line may name, by code, then any other account the lines already name. */
export async function openingAccountOptions(
  lineAccountIds: readonly string[],
): Promise<{ options: OpeningAccountOption[]; truncated: boolean }> {
  const index = await getChartIndex(CHART_PAGES);
  const named = await resolveJournalAccounts(lineAccountIds, index, LOOKUP_CEILING);
  const toOption = (account: GlAccount): OpeningAccountOption => ({
    id: account.id,
    code: account.code,
    name: account.name,
    currencyCode: account.currencyCode,
    controlKind: account.controlSubledgerKind,
    available: isOpeningAccount(account),
  });
  const accounts = new Map(
    [...index.accounts.values()].filter(isOpeningAccount).map((account) => [account.id, account]),
  );
  named.forEach((account, id) => accounts.set(id, account));
  return {
    options: [...accounts.values()].sort((a, b) => (a.code < b.code ? -1 : 1)).map(toOption),
    truncated: index.truncated,
  };
}

/**
 * The branches a line may name: the active branches of the bounded branch index (at most 500) and
 * the profile's own, then any other the lines already name. The head office is the field's own
 * blank choice.
 */
export async function openingBranchOptions(
  lineBranchIds: readonly string[],
  profile: Pick<BackendProfile, 'selected_branch' | 'branches'>,
): Promise<OpeningBranchOption[]> {
  const index = await getBranchIndex();
  const options = new Map<string, OpeningBranchOption>();
  index.forEach((branch, id) => {
    if (branch.status === 'ACTIVE') options.set(id, { id, name: branch.name, available: true });
  });
  [profile.selected_branch, ...profile.branches].forEach((branch) => {
    if (branch && !index.has(branch.id)) {
      options.set(branch.id, { id: branch.id, name: branch.name, available: true });
    }
  });
  new Set(lineBranchIds).forEach((id) => {
    if (options.has(id)) return;
    const name = index.get(id)?.name ?? `Branch ${shortId(id)}`;
    options.set(id, { id, name, available: false });
  });
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
}
