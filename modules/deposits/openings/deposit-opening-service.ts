import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { familyInfo, type DepositFamily } from '../families';
import type { ProductType } from '../products/deposit-product-contract';
import { viewsProducts } from '../products/deposit-product-rules';
import { listDepositProducts } from '../products/deposit-product-service';
import {
  bosaOpeningPageSchema,
  depositOpeningTotalsSchema,
  savingsOpeningPageSchema,
  type DepositOpeningLine,
} from './deposit-opening-contract';

const path = (family: DepositFamily, batchId: string) =>
  `${familyInfo(family).openingsApi}/${uuidSchema.parse(batchId)}`;

/** One page of what the family's accounts open with, by account number. */
export async function listDepositOpenings(
  family: DepositFamily,
  batchId: string,
  { page, size }: { page: number; size: number },
) {
  const url = `${path(family, batchId)}/lines${toQueryString({ page, size })}`;
  return family === 'savings'
    ? await apiGet(url, savingsOpeningPageSchema)
    : await apiGet(url, bosaOpeningPageSchema);
}

/** What the family's accounts open with in each branch. */
export const getDepositOpeningTotals = cache(async (family: DepositFamily, batchId: string) => {
  return await apiGet(`${path(family, batchId)}/totals`, depositOpeningTotalsSchema);
});

/** One savings line, on the page of the list it was opened from: the platform has no read of one
 * line (DG-7). `null` when it is no longer there. */
export async function findSavingsOpening(
  batchId: string,
  where: { page: number; size: number; productId: string; oldAccountNumber: string },
): Promise<DepositOpeningLine | null> {
  const { items } = await listDepositOpenings('savings', batchId, where);
  return (
    items.find(
      (line) =>
        line.productId === where.productId && line.oldAccountNumber === where.oldAccountNumber,
    ) ?? null
  );
}

export interface OpeningProduct {
  code: string;
  name: string;
  type: ProductType;
  currencyCode: string;
}

/** The family's products: one page of 100, saying so when there are more. `null` for who may not see
 * them, and the product is then typed by its code. A failed read rejects, so a page says so. */
export async function openingProducts(
  family: DepositFamily,
  holder: PermissionHolder,
): Promise<{ products: readonly OpeningProduct[]; more: boolean } | null> {
  if (!viewsProducts(holder, family)) return null;
  const { items, page } = await listDepositProducts(family, { page: 0, size: 100 });
  return {
    products: items.map(({ code, name, type, currencyCode }) => ({
      code,
      name,
      type,
      currencyCode,
    })),
    more: page.totalItems > items.length,
  };
}
