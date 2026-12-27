import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import type { ProblemView } from '@/lib/api/problem';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import type { SettlementAccount } from '../accounts/settlement-account-contract';
import { listAccounts, type Choices } from '../accounts/settlement-account-service';
import { viewsSettlementAccounts } from '../payments-permissions';
import {
  statementLinePageSchema,
  statementPageSchema,
  statementSchema,
  type LineResult,
} from './statement-contract';
import {
  STATEMENTS_API,
  statementLinesApi,
  statementsApi,
  type LineQuery,
  type StatementQuery,
} from './statement-query';
import { coverageOf } from './statement-rules';

/** One page of statements, the newest import first. */
export const listStatements = (query: StatementQuery) =>
  apiGet(statementsApi(query), statementPageSchema);

export const getStatement = cache(async (statementId: string) => {
  return await apiGet(`${STATEMENTS_API}/${uuidSchema.parse(statementId)}`, statementSchema);
});

/** One page of what a file brought that no earlier one had, in the order of the file. */
export const listStatementLines = (statementId: string, query: LineQuery) =>
  apiGet(statementLinesApi(uuidSchema.parse(statementId), query), statementLinePageSchema);

export type LineCounts = Record<LineResult, number>;

/** How many lines of a file ended in each way; `null` when they can't be read. The platform's import has
 * no such counts, so each is the total of a page of one. */
export async function countLines(statementId: string): Promise<LineCounts | null> {
  const count = async (result: LineResult) =>
    (await listStatementLines(statementId, { result, page: 0, size: 1 })).page.totalItems;
  const read = await load(
    Promise.all([
      count('UNMATCHED'),
      count('MATCHED'),
      count('CREATED_RECEIPT'),
      count('EXPLAINED'),
      count('IGNORED'),
    ]),
  );
  if (!read.ok) return null;
  const [UNMATCHED, MATCHED, CREATED_RECEIPT, EXPLAINED, IGNORED] = read.value;
  return { UNMATCHED, MATCHED, CREATED_RECEIPT, EXPLAINED, IGNORED };
}

export interface KnownAccounts {
  /** One page of 100, by code. Empty without a view of the accounts. */
  items: SettlementAccount[];
  truncated: boolean;
  /** Why they can't be read, for a page that shows more than their names. */
  problem: ProblemView | null;
  name: (accountId: string) => string;
}

/** The accounts statements are of: what a list calls them, and what its filter offers. */
export async function knownAccounts(holder: PermissionHolder): Promise<KnownAccounts> {
  const read = viewsSettlementAccounts(holder)
    ? await load(listAccounts({ page: 0, size: 100 }))
    : null;
  const items = read?.ok ? read.value.items : [];
  return {
    items,
    truncated: read?.ok === true && read.value.page.totalItems > items.length,
    problem: read?.ok === false ? read.problem : null,
    name: (accountId) =>
      items.find(({ id }) => id === accountId)?.name ?? `Account ${shortId(accountId)}`,
  };
}

/** The accounts in use whose statements can be read: each has a statement layout. */
export async function statementAccountChoices(): Promise<Choices> {
  const { items, page } = await listAccounts({ status: 'APPROVED', page: 0, size: 100 });
  return {
    options: items
      .filter(({ statementLayoutId }) => statementLayoutId !== null)
      .map(({ id, name, code }) => ({ value: id, label: `${name} (${code})` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    truncated: page.totalItems > items.length,
  };
}

/** The most accounts whose coverage a page shows, and the imports looked at for each. */
export const COVERED_ACCOUNTS = 10;
const LOOKED_AT = 10;

export interface AccountCoverage {
  account: Pick<SettlementAccount, 'id' | 'name'>;
  /** `null` when its imports or the business date can't be read. */
  coverage: ReturnType<typeof coverageOf> | null;
}

/** How far the statements go of each account that owes one every working day. `today` is `yyyy-mm-dd`,
 * and `null` where it isn't known: then nobody can say whether an account is up to date. */
export async function readCoverage(
  { items, truncated }: Pick<KnownAccounts, 'items' | 'truncated'>,
  today: string | null,
): Promise<{ rows: AccountCoverage[]; more: boolean; unseen: boolean }> {
  const expected = items.filter(
    ({ status, statementExpected }) => status === 'APPROVED' && statementExpected,
  );
  const rows = await Promise.all(
    expected.slice(0, COVERED_ACCOUNTS).map(async (account) => {
      if (today === null) return { account, coverage: null };
      const read = await load(listStatements({ accountId: account.id, page: 0, size: LOOKED_AT }));
      return { account, coverage: read.ok ? coverageOf(read.value.items, today) : null };
    }),
  );
  return { rows, more: expected.length > COVERED_ACCOUNTS, unseen: truncated };
}
