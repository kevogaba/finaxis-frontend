import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { toWireDate } from '@/lib/accounting/wire-date';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import {
  loanProductPageSchema,
  loanProductSchema,
  loanVersionPageSchema,
  loanVersionSchema,
  loanQuoteSchema,
  policyOptionPageSchema,
  policyOptionSchema,
  type LoanProduct,
} from './loan-product-contract';
import { currentRules, type CurrentRules } from './loan-product-rules';
import type { QuoteQuestion } from './loan-quote-rules';

export const PRODUCTS_API = '/api/v1/tenant/loan-products';
export const VERSIONS_API = '/api/v1/tenant/loan-product-versions';
const POLICIES_API = '/api/v1/tenant/loan-approval-policies';

interface Paging {
  page: number;
  size: number;
}

/** One page of the loan products, by code. */
export const listLoanProducts = ({ page, size }: Paging) =>
  apiGet(`${PRODUCTS_API}${toQueryString({ page, size })}`, loanProductPageSchema);

/** One product, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getLoanProduct = cache(async (productId: string) => {
  return await apiGet(`${PRODUCTS_API}/${uuidSchema.parse(productId)}`, loanProductSchema);
});

/** One page of a product's versions, the newest first. */
export async function listLoanVersions(productId: string, { page, size }: Paging) {
  return await apiGet(
    `${PRODUCTS_API}/${uuidSchema.parse(productId)}/versions${toQueryString({ page, size })}`,
    loanVersionPageSchema,
  );
}

export const getLoanVersion = cache(async (versionId: string) => {
  return await apiGet(`${VERSIONS_API}/${uuidSchema.parse(versionId)}`, loanVersionSchema);
});

/** The versions that matter now, from the product's newest 100 and the one in force, which may be
 * older than all of them. */
async function readRules(product: LoanProduct): Promise<CurrentRules> {
  const { items } = await listLoanVersions(product.id, { page: 0, size: 100 });
  const { inForceId } = product;
  const older = inForceId !== null && items.every(({ id }) => id !== inForceId);
  return currentRules(product, older ? [...items, await getLoanVersion(inForceId)] : items);
}

/** The same for one product, read once per request. */
export const getCurrentRules = cache(async (productId: string): Promise<CurrentRules> =>
  readRules(await getLoanProduct(productId)),
);

/** Each listed product's rules, one read a row because the list has none (LG-1). A failed read leaves
 * the product out, and its row says so. */
export async function rulesOf(
  products: readonly LoanProduct[],
): Promise<Map<string, CurrentRules>> {
  const reads = await Promise.all(
    products.map(async (product) => {
      const read = await load(readRules(product));
      return read.ok ? ([product.id, read.value] as const) : null;
    }),
  );
  return new Map(reads.filter((read) => read !== null));
}

/** What a loan would cost under a version of any status. The platform stores nothing. */
export async function getLoanQuote(
  versionId: string,
  { amount, instalments, startsOn }: QuoteQuestion,
) {
  const query = toQueryString({
    amount,
    instalments,
    starts_on: startsOn === null ? undefined : toWireDate(startsOn),
  });
  return await apiGet(
    `${VERSIONS_API}/${uuidSchema.parse(versionId)}/quote${query}`,
    loanQuoteSchema,
  );
}

/** The approval rules' names, for a holder who may read them; a short id for the rest. */
export async function policyNames(
  ids: readonly string[],
  holder: PermissionHolder,
): Promise<(id: string) => string> {
  const names = new Map<string, string>();
  if (canTenantWide(holder, 'loan_policy.view')) {
    await Promise.all(
      [...new Set(ids)].map(async (id) => {
        const policy = await load(
          apiGet(`${POLICIES_API}/${uuidSchema.parse(id)}`, policyOptionSchema),
        );
        if (policy.ok) names.set(id, `${policy.value.name} (${policy.value.code})`);
      }),
    );
  }
  return (id) => names.get(id) ?? `Approval rules ${shortId(id)}`;
}

/** The approved approval rules a product can name, or `null` when they can't be read. */
export async function policyOptions(holder: PermissionHolder) {
  if (!canTenantWide(holder, 'loan_policy.view')) return null;
  const read = await load(
    apiGet(
      `${POLICIES_API}${toQueryString({ status: 'APPROVED', page: 0, size: 100 })}`,
      policyOptionPageSchema,
    ),
  );
  if (!read.ok) return null;
  return { policies: read.value.items, truncated: read.value.page.totalPages > 1 };
}
