import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { Receipt } from '../receipts/receipt-contract';
import { getReceipt } from '../receipts/receipt-service';
import { undoRequestPageSchema, type UndoRequest } from './undo-contract';
import { undoListApiPath, type UndoQuery } from './undo-query';

/** One page of requests, the newest first. */
export const listUndoRequests = (query: UndoQuery) =>
  apiGet(undoListApiPath(query), undoRequestPageSchema);

/** The latest request about a receipt, or `null` when nobody asked. */
export async function latestUndoRequest(receiptId: string): Promise<UndoRequest | null> {
  const { items } = await listUndoRequests({
    ...{ receiptId: uuidSchema.parse(receiptId), page: 0, size: 1 },
  });
  // Never another receipt's, should the platform not know the filter.
  return items.find((request) => request.receiptId === receiptId) ?? null;
}

/** The receipts of one page of requests, by id: a request names only its receipt (PG-14). */
export async function receiptsAskedAbout(
  requests: readonly UndoRequest[],
): Promise<ReadonlyMap<string, Receipt>> {
  const reads = await Promise.all(
    [...new Set(requests.map(({ receiptId }) => receiptId))].map((id) => load(getReceipt(id))),
  );
  return new Map(
    reads.flatMap((read) =>
      read.ok ? [[read.value.receipt.id, read.value.receipt] as const] : [],
    ),
  );
}

/** Whether a request needs somebody other than who asked. Only they have to know, so nobody else's
 * page reads the setting. */
export async function readUndoSwitch(
  request: UndoRequest | null,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (request?.status !== 'PENDING' || request.requestedBy !== userId) return 'on';
  return readMakerCheckerSwitch('receipt_reversals', holder);
}
