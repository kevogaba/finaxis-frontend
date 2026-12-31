import 'server-only';
import { cache } from 'react';
import {
  canActAtBranch,
  canAnywhere,
  canTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load, type Loaded } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { getEmployer } from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { getShareProduct } from '@/modules/shares/products/share-product-service';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';
import { listAccounts, type Choices } from '../accounts/settlement-account-service';
import { RECEIPT_RECORD } from '../payments-permissions';
import {
  memberObligationsSchema,
  receiptDetailsSchema,
  receiptPageSchema,
  slipSchema,
  type PartType,
} from './receipt-contract';
import { receiptListApiPath, RECEIPTS_API, type ReceiptQuery } from './receipt-query';
import { partName } from './receipt-rules';
import { LAST_DAY } from './receive-form';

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
export async function getObligations(memberId: string, amount?: string) {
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

const ACCOUNTS_READ = 100;

/** The accounts in use whose money the holder may record, by name: one page of 100. `currencyCode` is
 * the institution's own, in which every one of them is kept. */
export async function receivingAccounts(
  holder: PermissionHolder,
): Promise<Choices & { currencyCode: string | null }> {
  const { items, page } = await listAccounts({
    ...{ status: 'APPROVED', page: 0, size: ACCOUNTS_READ },
  });
  const usable = items.filter(
    ({ kind, branchId }) =>
      kind !== 'CHEQUE_CLEARING' && canActAtBranch(holder, RECEIPT_RECORD, branchId),
  );
  return {
    options: usable
      .map(({ id, name, code }) => ({ value: id, label: `${name} (${code})` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    truncated: page.totalItems > items.length,
    currencyCode: usable[0]?.currencyCode ?? null,
  };
}

/** Today's business date, `yyyy-mm-dd`, or why it can't be read: for what compares with it. */
export async function readToday(): Promise<Loaded<string>> {
  const read = await load(getBusinessDate());
  return read.ok ? { ok: true, value: fromWireDate(read.value.date) } : read;
}

/** Today's business date, `yyyy-mm-dd`; the last day there is where it can't be read. It is a limit
 * for a date field, never a day to compare with. */
export async function businessToday(): Promise<string> {
  const today = await readToday();
  return today.ok ? today.value : LAST_DAY;
}
