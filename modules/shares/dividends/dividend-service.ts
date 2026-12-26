import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import {
  getAppropriation,
  listAppropriations,
} from '@/modules/accounting/appropriations/appropriation-service';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { formatShareAmount } from '../products/share-product-rules';
import { getShareProduct, listShareProducts } from '../products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '../shares-permissions';
import {
  dividendAllocationPageSchema,
  dividendPageSchema,
  dividendSchema,
  dividendTotalsSchema,
  type Dividend,
} from './dividend-contract';
import {
  allocationQueryString,
  type AllocationQuery,
  type DividendListQuery,
} from './dividend-query';

const DIVIDENDS = '/api/v1/dividend-declarations';
const APPROPRIATION_VIEW = 'appropriation.view';

/** One page of dividends, the newest first. */
export const listDividends = ({ status, page, size }: DividendListQuery) =>
  apiGet(`${DIVIDENDS}${toQueryString({ status, page, size })}`, dividendPageSchema);

/** `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getDividend = cache(async (id: string) => {
  return await apiGet(`${DIVIDENDS}/${uuidSchema.parse(id)}`, dividendSchema);
});
export const getDividendTotals = cache(async (id: string) => {
  return await apiGet(`${DIVIDENDS}/${uuidSchema.parse(id)}/totals`, dividendTotalsSchema);
});

/** One page of what each share account earns, by account number. */
export async function listAllocations(id: string, query: AllocationQuery) {
  return await apiGet(
    `${DIVIDENDS}/${uuidSchema.parse(id)}/allocations${allocationQueryString(query)}`,
    dividendAllocationPageSchema,
  );
}

/** Whether the decision needs somebody other than its makers. Only they have to know, so nobody
 * else's page reads the setting. */
export async function readDividendSwitch(
  dividend: Pick<Dividend, 'createdBy' | 'submittedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (dividend.createdBy !== userId && dividend.submittedBy !== userId) return 'on';
  return readMakerCheckerSwitch('dividends', holder);
}

export interface DividendProduct {
  id: string;
  name: string;
}

/** The share products a dividend sets a rate for: one page of 100, by code, and those of `rated` that
 * the page leaves out, because saving a dividend's rates replaces them all. */
export async function dividendProducts(
  rated: readonly string[] = [],
): Promise<{ products: DividendProduct[]; more: boolean }> {
  const { items, page } = await listShareProducts({ page: 0, size: 100 });
  const listed = new Set(items.map(({ id }) => id));
  const others = await Promise.all(
    rated.filter((id) => !listed.has(id)).map((id) => getShareProduct(id)),
  );
  return {
    products: [...items, ...others].map(({ id, name }) => ({ id, name })),
    more: page.totalItems > items.length,
  };
}

/** The products' names, for a holder who may read them; a short id for the rest. */
export async function dividendProductNames(
  holder: PermissionHolder,
): Promise<(id: string) => string> {
  const read = canTenantWide(holder, SHARE_PRODUCT_VIEW) ? await load(dividendProducts()) : null;
  const names = new Map(read?.ok ? read.value.products.map(({ id, name }) => [id, name]) : []);
  return (id) => names.get(id) ?? `Product ${shortId(id)}`;
}

/** How many of the newest posted appropriations are looked at for a dividend line. */
const LOOKED_AT = 10;

export type SurplusOptions =
  | { kind: 'forbidden' }
  | { kind: 'read'; options: { value: string; label: string }[]; more: boolean };

/**
 * The surpluses a dividend can be declared from: posted appropriations that set an amount aside for
 * one and have no live dividend yet. The platform's list carries no lines and takes no such filter
 * (SG-10), so the newest ten are read one by one: a picker's option set, a named paging exception
 * (AGENTS.md).
 */
export async function surplusOptions(holder: PermissionHolder): Promise<SurplusOptions> {
  if (!canTenantWide(holder, APPROPRIATION_VIEW)) return { kind: 'forbidden' };
  const [posted, declared] = await Promise.all([
    listAppropriations({ status: 'POSTED', page: 0, size: LOOKED_AT }),
    listDividends({ page: 0, size: 100 }),
  ]);
  const taken = new Set(
    declared.items
      .filter(({ status }) => status !== 'CANCELLED' && status !== 'REVERSED')
      .map(({ appropriationId }) => appropriationId),
  );
  const open = posted.items.filter(({ id }) => !taken.has(id));
  const read = await Promise.all(open.map(({ id }) => getAppropriation(id)));
  return {
    kind: 'read',
    options: read.flatMap(({ id, lines, yearEndDate, functionalCurrencyCode }) => {
      const line = lines?.find(({ kind }) => kind === 'DIVIDEND');
      return line === undefined
        ? []
        : [
            {
              value: id,
              label: `Year to ${formatBusinessDate(yearEndDate, 'short')}, ${formatShareAmount(line.amount, functionalCurrencyCode)} set aside`,
            },
          ];
    }),
    more: posted.page.totalItems > LOOKED_AT,
  };
}
