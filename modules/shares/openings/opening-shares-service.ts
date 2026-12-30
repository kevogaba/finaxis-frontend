import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { load } from '@/lib/api/load';
import type { LedgerDetailLine } from '@/modules/accounting/opening-balances/opening-detail';
import { readLedgerDetailLines } from '@/modules/accounting/opening-balances/opening-detail-service';
import { listShareProducts } from '../products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '../shares-permissions';
import { openingShareLinePageSchema, openingShareTotalsSchema } from './opening-shares-contract';

const path = (batchId: string) => `/api/v1/share-openings/${uuidSchema.parse(batchId)}`;

/** One page of what the members open with, by account number. */
export async function listOpeningShares(batchId: string, query: { page: number; size: number }) {
  return await apiGet(
    `${path(batchId)}/lines${toQueryString({ page: query.page, size: query.size })}`,
    openingShareLinePageSchema,
  );
}

/** What the members open with in each branch. */
export const getOpeningShareTotals = cache(async (batchId: string) => {
  return await apiGet(`${path(batchId)}/totals`, openingShareTotalsSchema);
});

/** The batch's own lines on the share capital control account, or `null` when they can't be told. */
export async function readLedgerShareLines(
  batchId: string,
  holder: PermissionHolder,
): Promise<readonly LedgerDetailLine[] | null> {
  const lines = await readLedgerDetailLines(batchId, holder, ['SHARE_CAPITAL']);
  return lines?.get('SHARE_CAPITAL') ?? null;
}

export interface ShareProductChoice {
  id: string;
  code: string;
  name: string;
}

/** The products a member's shares can be of: one page of 100, saying so when there are more. `null`
 * where they can't be read, and the product is then typed by its code. */
export async function shareProductChoices(
  holder: PermissionHolder,
): Promise<{ products: readonly ShareProductChoice[]; more: boolean } | null> {
  if (!canTenantWide(holder, SHARE_PRODUCT_VIEW)) return null;
  const read = await load(listShareProducts({ page: 0, size: 100 }));
  if (!read.ok) return null;
  const { items, page } = read.value;
  return {
    products: items.map(({ id, code, name }) => ({ id, code, name })),
    more: page.totalItems > items.length,
  };
}
