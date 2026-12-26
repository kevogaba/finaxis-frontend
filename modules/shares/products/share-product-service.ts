import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { getMappingSet } from '@/modules/accounting/mapping-sets/mapping-service';
import {
  approvedMappingSets,
  type MappingSetOptions,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import {
  shareProductPageSchema,
  shareProductSchema,
  shareTermsPageSchema,
  shareTermsSchema,
  type ShareTerms,
} from './share-product-contract';
import { currentTerms } from './share-product-rules';

interface Paging {
  page: number;
  size: number;
}

const PRODUCTS = '/api/v1/tenant/share-products';
const VERSIONS = '/api/v1/tenant/share-product-versions';

/** One page of products, by code. */
export function listShareProducts({ page, size }: Paging) {
  return apiGet(`${PRODUCTS}${toQueryString({ page, size })}`, shareProductPageSchema);
}

/** One product, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getShareProduct = cache(async (productId: string) => {
  return await apiGet(`${PRODUCTS}/${uuidSchema.parse(productId)}`, shareProductSchema);
});

/** One page of a product's versions, the newest first. */
export async function listShareTerms(productId: string, { page, size }: Paging) {
  return await apiGet(
    `${PRODUCTS}/${uuidSchema.parse(productId)}/versions${toQueryString({ page, size })}`,
    shareTermsPageSchema,
  );
}

export const getShareTerms = cache(async (versionId: string) => {
  return await apiGet(`${VERSIONS}/${uuidSchema.parse(versionId)}`, shareTermsSchema);
});

/** The approved terms and those waiting, from the product's newest 100 versions: the list takes no
 * status. */
export async function getCurrentTerms(productId: string) {
  const { items } = await listShareTerms(productId, { page: 0, size: 100 });
  return currentTerms(items);
}

/** Each listed product's newest version, one read a row because the list has no terms. A failed read
 * leaves the product out, and its row shows a dash. */
export async function newestTerms(
  productIds: readonly string[],
): Promise<Map<string, ShareTerms | null>> {
  const reads = await Promise.all(
    productIds.map(async (id) => {
      const page = await load(listShareTerms(id, { page: 0, size: 1 }));
      return page.ok ? ([id, page.value.items[0] ?? null] as const) : null;
    }),
  );
  return new Map(reads.filter((read) => read !== null));
}

/** The sets' names, for a holder who may read them; a short id for the rest. */
export async function mappingSetNames(
  ids: readonly string[],
  holder: PermissionHolder,
): Promise<(id: string) => string> {
  const names = new Map<string, string>();
  if (canTenantWide(holder, 'account_mapping.view')) {
    await Promise.all(
      [...new Set(ids)].map(async (id) => {
        const set = await load(getMappingSet(id));
        if (set.ok) names.set(id, `${set.value.name} (${set.value.code})`);
      }),
    );
  }
  return (id) => names.get(id) ?? `Set ${shortId(id)}`;
}

/** The approved sets terms can name, or `null` when they can't be read. */
export async function mappingSetOptions(
  holder: PermissionHolder,
): Promise<MappingSetOptions | null> {
  return canTenantWide(holder, 'account_mapping.view') ? approvedMappingSets() : null;
}

/** Whether these terms need somebody other than this person. Only their proposer has to know, so
 * nobody else's page reads the setting. */
export async function readTermsSwitch(
  terms: Pick<ShareTerms, 'status' | 'proposedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (terms.status !== 'PENDING' || terms.proposedBy !== userId) return 'on';
  return readMakerCheckerSwitch('share_products', holder);
}
