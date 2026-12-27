import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { ReceiptDetails } from '../receipts/receipt-contract';
import { getReceipt } from '../receipts/receipt-service';
import { itemDetailsSchema, itemPageSchema, type Claim, type Item } from './unidentified-contract';
import { ITEMS_API, itemsApi, type ItemQuery } from './unidentified-query';

/** One page of money nobody recognises, the oldest first. */
export const listItems = (query: ItemQuery, today: string | null) =>
  apiGet(itemsApi(query, today), itemPageSchema);

export const getItem = cache(async (itemId: string) => {
  return await apiGet(`${ITEMS_API}/${uuidSchema.parse(itemId)}`, itemDetailsSchema);
});

export interface ItemRow {
  item: Item;
  /** How the money came; `null` when it can't be read. */
  receipt: ReceiptDetails | null;
  /** Whether what somebody said of it waits for a second person. */
  waits: boolean;
}

/** How each item of a page came and whether something was said of it: the platform's list names neither
 * (PG-18), so both are read once a row, at most the page's size. */
export const withReceipts = (items: readonly Item[]): Promise<ItemRow[]> =>
  Promise.all(
    items.map(async (item) => {
      const [receipt, details] = await Promise.all([
        load(getReceipt(item.receiptId)),
        item.status === 'OPEN' ? load(getItem(item.id)) : null,
      ]);
      return {
        item,
        receipt: receipt.ok ? receipt.value : null,
        waits:
          details?.ok === true &&
          details.value.resolutions.some(({ status }) => status === 'PENDING'),
      };
    }),
  );

/** Whether what was said needs somebody other than who said it. Only they have to know, so nobody
 * else's page reads the setting. */
export async function readClaimSwitch(
  claim: Claim | undefined,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (claim?.requestedBy !== userId) return 'on';
  return readMakerCheckerSwitch('suspense_resolutions', holder);
}
