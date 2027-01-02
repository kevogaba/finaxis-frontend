import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { viewsProducts } from '../products/loan-product-rules';
import { listLoanProducts } from '../products/loan-product-service';
import {
  loanOpeningPageSchema,
  loanOpeningTotalsSchema,
  type LoanOpeningLine,
} from './loan-opening-contract';

export const openingsApi = (batchId: string) =>
  `/api/v1/loan-openings/${uuidSchema.parse(batchId)}`;

/** One page of the loans a batch opens, by old loan number. */
export async function listLoanOpenings(
  batchId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `${openingsApi(batchId)}/lines${toQueryString({ page, size })}`,
    loanOpeningPageSchema,
  );
}

/** What the loans owe in each branch. */
export const getLoanOpeningTotals = cache(async (batchId: string) => {
  return await apiGet(`${openingsApi(batchId)}/totals`, loanOpeningTotalsSchema);
});

/** One loan, on the page of the list it was opened from: the platform has no read of one line
 * (LG-6). `null` when it is no longer there. */
export async function findLoanOpening(
  batchId: string,
  where: { page: number; size: number; oldLoanNumber: string },
): Promise<LoanOpeningLine | null> {
  const { items } = await listLoanOpenings(batchId, where);
  return items.find((line) => line.oldLoanNumber === where.oldLoanNumber) ?? null;
}

export interface OpeningLoanProduct {
  code: string;
  name: string;
}

/** The loan products: one page of 100, saying so when there are more. `null` for who may not see
 * them, and the product is then typed by its code. A failed read rejects, so a page says so. */
export async function openingLoanProducts(
  holder: PermissionHolder,
): Promise<{ products: readonly OpeningLoanProduct[]; more: boolean } | null> {
  if (!viewsProducts(holder)) return null;
  const { items, page } = await listLoanProducts({ page: 0, size: 100 });
  return {
    products: items.map(({ code, name }) => ({ code, name })),
    more: page.totalItems > items.length,
  };
}
