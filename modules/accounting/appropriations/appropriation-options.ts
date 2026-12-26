import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load, type Loaded } from '@/lib/api/load';
import { shortId } from '@/lib/format';
import type { GlAccount } from '../chart/chart-contract';
import {
  getChartIndex,
  readFunctionalCurrency,
  resolveJournalAccounts,
} from '../journals/account-options';
import { MAX_TRANSFERS, type TransferAccount } from './transfer-account';

/** What only the ledger's own acts fill: retained earnings pays, the statutory reserve has its field. */
const RESERVED: readonly (string | null)[] = ['RETAINED_EARNINGS', 'STATUTORY_RESERVE'];

/** `AppropriationPolicy.canTakeTransfer`. An unknown currency is left for the platform to judge. */
function canTakeTransfer(account: GlAccount, currency: string | null): boolean {
  return (
    account.status === 'ACTIVE' &&
    account.usage === 'POSTABLE' &&
    account.accountClass === 'EQUITY' &&
    !account.isControlAccount &&
    !RESERVED.includes(account.designation) &&
    (currency === null || account.currencyCode === currency)
  );
}

export interface TransferAccountOptions {
  accounts: TransferAccount[];
  truncated: boolean;
  currency: string | null;
}

/**
 * The transfer picker's accounts, by code, then the accounts a draft holds that it wouldn't offer,
 * so a save never sends an account the form doesn't show. A draft passes its own currency.
 */
export async function transferAccountOptions(
  holder: PermissionHolder,
  current: readonly string[],
  draftCurrency?: string,
): Promise<Loaded<TransferAccountOptions>> {
  const index = await load(getChartIndex());
  if (!index.ok) return index;
  const [currency, held] = await Promise.all([
    draftCurrency ?? readFunctionalCurrency(holder, index.value),
    // The transfers' accounts and the dividend's.
    resolveJournalAccounts(current, index.value, MAX_TRANSFERS + 1),
  ]);
  const labelOf = (account: GlAccount) => `${account.code} · ${account.name}`;
  const available = [...index.value.accounts.values(), ...held.values()]
    .filter((account) => canTakeTransfer(account, currency))
    .sort((a, b) => (a.code < b.code ? -1 : 1))
    .map((account) => ({ id: account.id, label: labelOf(account), state: 'available' as const }));
  const offered = new Map<string, TransferAccount>(available.map((item) => [item.id, item]));
  for (const id of current) {
    if (offered.has(id)) continue;
    const account = held.get(id);
    offered.set(
      id,
      account === undefined
        ? { id, label: `Account ${shortId(id)}`, state: 'unread' }
        : { id, label: labelOf(account), state: 'unsuitable' },
    );
  }
  return {
    ok: true,
    value: { accounts: [...offered.values()], truncated: index.value.truncated, currency },
  };
}
