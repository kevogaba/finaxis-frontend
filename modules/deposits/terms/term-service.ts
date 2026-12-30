import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import { listDepositAccounts } from '../accounts/deposit-account-service';
import { familyInfo } from '../families';
import type { ProductRules } from '../products/deposit-product-contract';
import { isTerm, viewsProducts } from '../products/deposit-product-rules';
import { getCurrentRules } from '../products/deposit-product-service';
import { accountLabel } from '../transfers/transfer-rules';
import { earlyEndingSchema, termPageSchema, type DepositTerm } from './term-contract';

/** The most savings accounts of one member the forms offer. */
const MOST_ACCOUNTS = 100;

const accountApi = (accountId: string) =>
  `${familyInfo('savings').accountsApi}/${uuidSchema.parse(accountId)}`;

/** The account's terms, the newest first. */
export const listTerms = (accountId: string, { page, size }: { page: number; size: number }) =>
  apiGet(
    `${accountApi(accountId)}/terms?page=${String(page)}&size=${String(size)}`,
    termPageSchema,
  );

/** The term that runs, which is always the newest one. Read once per request. */
export const getRunningTerm = cache(async (accountId: string): Promise<DepositTerm | null> => {
  const { items } = await listTerms(accountId, { page: 0, size: 1 });
  return items.find(({ status }) => status === 'RUNNING') ?? null;
});

/** What ending the running term today would come to. */
export const getEarlyEnding = (accountId: string) =>
  apiGet(`${accountApi(accountId)}/running-term/early-ending`, earlyEndingSchema);

/** The member's other savings accounts that aren't fixed or call deposits, and whether some are left
 * out because there are too many. A read that fails rejects: having none is something else. */
export async function otherSavings({
  id,
  memberId,
  currencyCode,
}: Pick<DepositAccount, 'id' | 'memberId' | 'currencyCode'>): Promise<{
  accounts: DepositAccount[];
  more: boolean;
}> {
  const query = { memberId, page: 0, size: MOST_ACCOUNTS };
  const { items, page } = await listDepositAccounts('savings', query);
  return {
    accounts: items.filter(
      (account) =>
        account.id !== id &&
        account.status !== 'CLOSED' &&
        account.currencyCode === currencyCode &&
        !isTerm(account.productType),
    ),
    more: page.totalItems > items.length,
  };
}

/** The account a term's money moves to at the end, by name, where the reader may see it. */
export async function targetOf(
  account: Pick<DepositAccount, 'id' | 'memberId' | 'currencyCode'>,
  term: Pick<DepositTerm, 'transferTo'>,
): Promise<string | null> {
  if (term.transferTo === null) return null;
  const others = await load(otherSavings(account));
  const target = others.ok && others.value.accounts.find(({ id }) => id === term.transferTo);
  return target ? accountLabel(target) : null;
}

/** The product's rules in force today, where the reader may see them. */
export async function rulesToday(
  productId: string,
  holder: PermissionHolder,
): Promise<ProductRules | null> {
  if (!viewsProducts(holder, 'savings')) return null;
  const read = await load(getCurrentRules('savings', productId, holder));
  return read.ok ? read.value.inForce : null;
}
