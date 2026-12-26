import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { listShareAccounts, listShareMovements } from '../accounts/share-account-service';
import { SHARE_ACCOUNT_VIEW } from '../shares-permissions';
import type { ShareAccount, ShareMovement } from '../accounts/share-account-contract';
import {
  shareOffsetPageSchema,
  shareOffsetSchema,
  shareReversalPageSchema,
  shareReversalSchema,
  shareTransferPageSchema,
  shareTransferSchema,
  type ShareRequest,
} from './request-contract';
import { shareRequestQueryString, type ShareRequestQuery } from './request-query';

const TRANSFERS = '/api/v1/share-transfers';
const REVERSALS = '/api/v1/share-reversals';
const OFFSETS = '/api/v1/share-offsets';

/** One page of transfers, the newest first, out of accounts of branches the reader may view. */
export const listShareTransfers = (query: ShareRequestQuery) =>
  apiGet(`${TRANSFERS}${shareRequestQueryString(query)}`, shareTransferPageSchema);
export const listShareReversals = (query: ShareRequestQuery) =>
  apiGet(`${REVERSALS}${shareRequestQueryString(query)}`, shareReversalPageSchema);
export const listShareOffsets = (query: ShareRequestQuery) =>
  apiGet(`${OFFSETS}${shareRequestQueryString(query)}`, shareOffsetPageSchema);

/** `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getShareTransfer = cache(async (id: string) => {
  return await apiGet(`${TRANSFERS}/${uuidSchema.parse(id)}`, shareTransferSchema);
});
export const getShareReversal = cache(async (id: string) => {
  return await apiGet(`${REVERSALS}/${uuidSchema.parse(id)}`, shareReversalSchema);
});
export const getShareOffset = cache(async (id: string) => {
  return await apiGet(`${OFFSETS}/${uuidSchema.parse(id)}`, shareOffsetSchema);
});

/** Whether the decision needs somebody other than this person. Only who asked has to know, so nobody
 * else's page reads the setting. */
export async function readRequestSwitch(
  kind: 'share_transfers' | 'share_reversals',
  request: Pick<ShareRequest, 'status' | 'askedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (request.status !== 'PENDING' || request.askedBy !== userId) return 'on';
  return readMakerCheckerSwitch(kind, holder);
}

/** The account a member already has for a product, `null` for none, `undefined` where that isn't
 * known: an account keeps its branch when its member moves, so a branch-scoped reader who is shown
 * none may be missing one. */
export async function accountForProduct(
  memberId: string,
  productId: string,
  holder: PermissionHolder,
): Promise<ShareAccount | null | undefined> {
  const read = await load(listShareAccounts({ memberId, productId, page: 0, size: 1 }));
  if (!read.ok) return undefined;
  return read.value.items[0] ?? (canTenantWide(holder, SHARE_ACCOUNT_VIEW) ? null : undefined);
}

/** The payment a reversal undoes, among the account's newest 100 movements: the platform reads no
 * movement by its id (SG-8). */
export async function reversedPayment(
  accountId: string,
  movementId: string,
): Promise<ShareMovement | null> {
  const read = await load(listShareMovements(accountId, { page: 0, size: 100 }));
  return read.ok ? (read.value.items.find(({ id }) => id === movementId) ?? null) : null;
}
