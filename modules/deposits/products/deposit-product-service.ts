import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { fromWireDate, isoTodayIn } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { familyInfo, type DepositFamily } from '../families';
import {
  depositProductPageSchema,
  depositProductSchema,
  productRulesPageSchema,
  productRulesSchema,
} from './deposit-product-contract';
import { currentRules, type CurrentRules } from './deposit-product-rules';

interface Paging {
  page: number;
  size: number;
}

/** One page of a family's products, by code. */
export function listDepositProducts(family: DepositFamily, { page, size }: Paging) {
  return apiGet(
    `${familyInfo(family).productsApi}${toQueryString({ page, size })}`,
    depositProductPageSchema,
  );
}

/** One product, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getDepositProduct = cache(async (family: DepositFamily, productId: string) => {
  return await apiGet(
    `${familyInfo(family).productsApi}/${uuidSchema.parse(productId)}`,
    depositProductSchema,
  );
});

/** One page of a product's versions, the newest first. */
export async function listProductRules(
  family: DepositFamily,
  productId: string,
  { page, size }: Paging,
) {
  return await apiGet(
    `${familyInfo(family).productsApi}/${uuidSchema.parse(productId)}/versions${toQueryString({ page, size })}`,
    productRulesPageSchema[family],
  );
}

export const getProductRules = cache(async (family: DepositFamily, versionId: string) => {
  return await apiGet(
    `${familyInfo(family).versionsApi}/${uuidSchema.parse(versionId)}`,
    productRulesSchema[family],
  );
});

/** The day rules are in force on: the business date, or the institution's calendar day for a reader
 * who may not see it. */
const readToday = cache(async (readsBusinessDate: boolean): Promise<string> => {
  const read = readsBusinessDate ? await load(getBusinessDate()) : null;
  return read?.ok ? fromWireDate(read.value.date) : isoTodayIn(await getOrganisationTimeZone());
});

export const depositsToday = (holder: PermissionHolder): Promise<string> =>
  readToday(canTenantWide(holder, 'business_date.view'));

/** The rules in force, those approved for later and those waiting, from the product's newest 100
 * versions: the list takes no status. Read once per request. */
const readCurrentRules = cache(
  async (
    family: DepositFamily,
    productId: string,
    readsBusinessDate: boolean,
  ): Promise<CurrentRules> => {
    const [{ items }, today] = await Promise.all([
      listProductRules(family, productId, { page: 0, size: 100 }),
      readToday(readsBusinessDate),
    ]);
    return currentRules(items, today);
  },
);

// A profile's holder is a new object each time, so the cache is keyed on what it allows.
export const getCurrentRules = (
  family: DepositFamily,
  productId: string,
  holder: PermissionHolder,
): Promise<CurrentRules> =>
  readCurrentRules(family, productId, canTenantWide(holder, 'business_date.view'));

/** Each listed product's rules, one read a row because the list has none. A failed read leaves the
 * product out, and its row shows a dash. */
export async function rulesOf(
  family: DepositFamily,
  productIds: readonly string[],
  holder: PermissionHolder,
): Promise<Map<string, CurrentRules>> {
  const reads = await Promise.all(
    productIds.map(async (id) => {
      const read = await load(getCurrentRules(family, id, holder));
      return read.ok ? ([id, read.value] as const) : null;
    }),
  );
  return new Map(reads.filter((read) => read !== null));
}
