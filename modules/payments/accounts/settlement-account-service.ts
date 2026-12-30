import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SelectOption } from '@/lib/countries';
import { shortId } from '@/lib/format';
import { getGlAccount } from '@/modules/accounting/chart/chart-service';
import { getMappingSet } from '@/modules/accounting/mapping-sets/mapping-service';
import { approvedMappingSets } from '@/modules/accounting/posting-rules/posting-rule-service';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { FileKind } from '../file-layouts/file-layout-contract';
import { getFileLayout, listFileLayouts } from '../file-layouts/file-layout-service';
import {
  accountBalanceSchema,
  settlementAccountPageSchema,
  settlementAccountSchema,
  type SettlementAccount,
} from './settlement-account-contract';
import { accountListApiPath, type AccountQuery } from './settlement-account-query';

/** One page of accounts, by code. */
export function listAccounts(query: AccountQuery) {
  return apiGet(accountListApiPath(query), settlementAccountPageSchema);
}

/** One account, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getAccount = cache(async (accountId: string) => {
  return await apiGet(
    `/api/v1/tenant/settlement-accounts/${uuidSchema.parse(accountId)}`,
    settlementAccountSchema,
  );
});

/** What is on an account now. */
export function getAccountBalance(accountId: string) {
  return apiGet(
    `/api/v1/tenant/settlement-accounts/${uuidSchema.parse(accountId)}/float`,
    accountBalanceSchema,
  );
}

/** A picker's choices, and whether there are more than it holds. */
export interface Choices {
  options: SelectOption[];
  truncated: boolean;
  /** The list couldn't be read: the options are only what is in use already. */
  unread?: true;
}

/** The layouts in use for one kind of file: one page of 100, by code. `null` when they can't be read. */
export async function layoutChoices(kind: FileKind): Promise<Choices | null> {
  const page = await load(listFileLayouts({ kind, status: 'ACTIVE', page: 0, size: 100 }));
  if (!page.ok) return null;
  return {
    options: page.value.items.map(({ id, name, code }) => ({
      value: id,
      label: `${name} (${code})`,
    })),
    truncated: page.value.page.totalItems > page.value.items.length,
  };
}

export interface LayoutChoices {
  statements: Choices | null;
  payouts: Choices | null;
}

/** What an account can be told about its files. */
export async function accountLayoutChoices(): Promise<LayoutChoices> {
  const [statements, payouts] = await Promise.all([
    layoutChoices('STATEMENT'),
    layoutChoices('PAYOUT_BATCH'),
  ]);
  return { statements, payouts };
}

/** The same for an account in use. What it uses now stays a choice where the list leaves it out (more
 * than 100, retired, or unreadable), or its form would show nothing and still save it. */
export async function settingsLayoutChoices({
  statementLayoutId,
  payoutLayoutId,
}: Pick<SettlementAccount, 'statementLayoutId' | 'payoutLayoutId'>): Promise<LayoutChoices> {
  const withCurrent = async (choices: Choices | null, id: string | null) => {
    if (id === null || choices?.options.some(({ value }) => value === id)) return choices;
    const layout = await load(getFileLayout(id));
    const label = layout.ok
      ? `${layout.value.name} (${layout.value.code})`
      : `Layout ${shortId(id)}`;
    const current = { value: id, label };
    return choices === null
      ? { options: [current], truncated: false, unread: true as const }
      : { ...choices, options: [current, ...choices.options] };
  };
  const { statements, payouts } = await accountLayoutChoices();
  const [kept, keptPayouts] = await Promise.all([
    withCurrent(statements, statementLayoutId),
    withCurrent(payouts, payoutLayoutId),
  ]);
  return { statements: kept, payouts: keptPayouts };
}

/** The active branches by name: the branch index, at most 500 of them. */
export async function branchChoices(): Promise<Choices> {
  const { entries, capped } = await getBranchIndexResult();
  return {
    options: [...entries]
      .filter(([, { status }]) => status === 'ACTIVE')
      .map(([id, { name }]) => ({ value: id, label: name })),
    truncated: capped,
  };
}

/** The approved mapping sets: one page of 100. `null` when the holder can't read them. */
export async function mappingSetChoices(holder: PermissionHolder): Promise<Choices | null> {
  if (!canTenantWide(holder, 'account_mapping.view')) return null;
  const read = await approvedMappingSets();
  return (
    read && {
      options: read.sets.map(({ id, name, code }) => ({ value: id, label: `${name} (${code})` })),
      truncated: read.truncated,
    }
  );
}

export interface AccountNames {
  mappingSet: string;
  ledgerAccount: string;
  statementLayout: string | null;
  payoutLayout: string | null;
}

/** What an account's record calls the things it names by id; a short id for what can't be read. */
export async function accountNames(
  account: SettlementAccount,
  holder: PermissionHolder,
): Promise<AccountNames> {
  const layoutName = async (id: string | null) => {
    if (id === null) return null;
    const layout = await load(getFileLayout(id));
    return layout.ok ? layout.value.name : `Layout ${shortId(id)}`;
  };
  const [set, ledger, statementLayout, payoutLayout] = await Promise.all([
    canTenantWide(holder, 'account_mapping.view')
      ? load(getMappingSet(account.mappingSetId))
      : null,
    canTenantWide(holder, 'gl_account.view') ? load(getGlAccount(account.glAccountId)) : null,
    layoutName(account.statementLayoutId),
    layoutName(account.payoutLayoutId),
  ]);
  return {
    mappingSet: set?.ok
      ? `${set.value.name} (${set.value.code})`
      : `Set ${shortId(account.mappingSetId)}`,
    ledgerAccount: ledger?.ok
      ? `${ledger.value.code} · ${ledger.value.name}`
      : `Account ${shortId(account.glAccountId)}`,
    statementLayout,
    payoutLayout,
  };
}

/** Whether this account needs somebody other than this person. Only its proposer has to know, so
 * nobody else's page reads the setting. */
export async function readAccountSwitch(
  { status, proposedBy }: Pick<SettlementAccount, 'status' | 'proposedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (status !== 'PENDING' || proposedBy !== userId) return 'on';
  return readMakerCheckerSwitch('settlement_accounts', holder);
}
