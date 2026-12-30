import 'server-only';
import { cache } from 'react';
import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getEmployer } from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { getShareProduct } from '@/modules/shares/products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';
import {
  memberObligationsSchema,
  receiptDetailsSchema,
  receiptPageSchema,
  slipSchema,
  type PartType,
} from './receipt-contract';
import { receiptListApiPath, RECEIPTS_API, type ReceiptQuery } from './receipt-query';
import { partName } from './receipt-rules';

export const listReceipts = (query: ReceiptQuery) =>
  apiGet(receiptListApiPath(query), receiptPageSchema);

export const getReceipt = cache(async (receiptId: string) => {
  return await apiGet(`${RECEIPTS_API}/${uuidSchema.parse(receiptId)}`, receiptDetailsSchema);
});

export async function getSlip(receiptId: string) {
  return await apiGet(`${RECEIPTS_API}/${uuidSchema.parse(receiptId)}/slip`, slipSchema);
}

/** What a member can pay and, with an amount, what the by-laws would have it pay. Nothing is
 * recorded, and the receipt decides again. */
export async function getObligations(memberId: string, amount: string) {
  return await apiGet(
    `/api/v1/members/${uuidSchema.parse(memberId)}/obligations${toQueryString({ amount })}`,
    memberObligationsSchema,
  );
}

/** The employers of one page of receipts, by id. One the reader can't view is left out. */
export async function employerNames(
  ids: readonly string[],
  holder: PermissionHolder,
): Promise<ReadonlyMap<string, string>> {
  if (!canAnywhere(holder, EMPLOYER_VIEW)) return new Map();
  const names = await Promise.all(
    [...new Set(ids)].map(async (id) => {
      const employer = await load(getEmployer(id));
      return employer.ok ? ([[id, employer.value.name]] as const) : [];
    }),
  );
  return new Map(names.flat());
}

/** What each part paid: shares go by their product's name where the reader may see it. */
export async function namedParts<P extends { type: PartType; reference: string }>(
  parts: readonly P[],
  holder: PermissionHolder,
): Promise<(P & { name: string })[]> {
  return await Promise.all(
    parts.map(async (part) => {
      const product =
        part.type === 'SHARES' && canTenantWide(holder, SHARE_PRODUCT_VIEW)
          ? await load(getShareProduct(part.reference))
          : null;
      return {
        ...part,
        name: partName(part.type, part.reference, product?.ok ? product.value.name : null),
      };
    }),
  );
}
