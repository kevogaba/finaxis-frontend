import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { load } from '@/lib/api/load';
import { listGlAccounts } from '@/modules/accounting/chart/chart-service';
import { readAllOpeningLines } from '@/modules/accounting/opening-balances/opening-service';
import { listShareProducts } from '../products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '../shares-permissions';
import { openingShareLinePageSchema, openingShareTotalsSchema } from './opening-shares-contract';
import type { LedgerShareLine } from './opening-shares-rules';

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

/**
 * The batch's own lines on the share capital control account, to compare with the members'. `null`
 * when they can't be told: no access to the chart, no such account, or the batch changed while it was
 * read. The platform can't filter a batch's lines by account (SG-5), so all of them are read: at most
 * 2,000, as the line editor does.
 */
export async function readLedgerShareLines(
  batchId: string,
  holder: PermissionHolder,
): Promise<readonly LedgerShareLine[] | null> {
  if (!canTenantWide(holder, 'gl_account.view')) return null;
  const controls = await listGlAccounts({
    cursor: null,
    trail: [],
    size: 100,
    control: true,
    status: null,
    accountClass: null,
    balanceWatch: null,
    search: null,
    malformed: false,
  });
  const shareCapital = new Set(
    controls.items
      .filter((account) => account.controlSubledgerKind === 'SHARE_CAPITAL')
      .map((account) => account.id),
  );
  if (shareCapital.size === 0) return null;
  const read = await readAllOpeningLines(batchId);
  return read.complete ? read.lines.filter((line) => shareCapital.has(line.accountId)) : null;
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
