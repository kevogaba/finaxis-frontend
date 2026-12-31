import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { toWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { familyInfo, type DepositFamily } from '../families';
import { listDepositProducts } from '../products/deposit-product-service';
import {
  accountPageSchema,
  accountRecordSchema,
  memberStatementSchema,
  movementPageSchema,
  statementSchema,
} from './deposit-account-contract';
import { accountsApiPath, type DepositAccountQuery } from './deposit-account-query';

const path = (family: DepositFamily, accountId: string) =>
  `${familyInfo(family).accountsApi}/${uuidSchema.parse(accountId)}`;

/** One page of a family's accounts by number, of the branches the reader may view. */
export const listDepositAccounts = (family: DepositFamily, query: DepositAccountQuery) =>
  apiGet(accountsApiPath(family, query), accountPageSchema[family]);

/** One account, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getDepositAccount = cache(async (family: DepositFamily, accountId: string) => {
  return await apiGet(path(family, accountId), accountRecordSchema[family]);
});

/** One page of what moved an account, the newest first. */
export async function listDepositMovements(
  family: DepositFamily,
  accountId: string,
  query: { page: number; size: number },
) {
  return await apiGet(
    `${path(family, accountId)}/movements${toQueryString({ page: query.page, size: query.size })}`,
    movementPageSchema,
  );
}

export interface StatementQuery {
  /** ISO dates, both included. */
  from: string;
  to: string;
  cursor: string | null;
  size: number;
}

/** One page of a statement, the oldest first. The cursor is sealed for this reader, account and
 * window. */
export async function getDepositStatement(
  family: DepositFamily,
  accountId: string,
  query: StatementQuery,
) {
  return await apiGet(
    `${path(family, accountId)}/statement${toQueryString({
      from: toWireDate(query.from),
      to: toWireDate(query.to),
      cursor: query.cursor ?? undefined,
      size: query.size,
    })}`,
    statementSchema,
  );
}

/** What a member holds on a day, the two families apart and paged together. */
export async function getMemberStatement(
  memberId: string,
  { on, page, size }: { on: string; page: number; size: number },
) {
  const day = toWireDate(on);
  return await apiGet(
    `/api/v1/deposits/member-statements/${uuidSchema.parse(memberId)}${toQueryString({ from: day, to: day, page, size })}`,
    memberStatementSchema,
  );
}

/** The Product filter's options: a family's first 100 products by code, or `null` for a reader who may
 * not see products. */
export async function productChoices(
  family: DepositFamily,
  holder: PermissionHolder,
): Promise<{ products: readonly { id: string; name: string }[]; more: boolean } | null> {
  if (!canTenantWide(holder, familyInfo(family).productView)) return null;
  const read = await load(listDepositProducts(family, { page: 0, size: 100 }));
  if (!read.ok) return null;
  const { items, page } = read.value;
  return {
    products: items.map(({ id, name }) => ({ id, name })),
    more: page.totalItems > items.length,
  };
}
