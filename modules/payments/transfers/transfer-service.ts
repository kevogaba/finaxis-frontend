import 'server-only';
import { cache } from 'react';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { PermissionHolder } from '@/auth/permissions';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { Choices } from '../accounts/settlement-account-service';
import type { Till } from '../tills/till-contract';
import { getTill, listTills } from '../tills/till-service';
import { cashTransferPageSchema, cashTransferSchema, type CashTransfer } from './transfer-contract';
import { transferListApiPath, TRANSFERS_API, type TransferQuery } from './transfer-query';

/** One page of transfers, the newest first. */
export const listTransfers = (query: TransferQuery) =>
  apiGet(transferListApiPath(query), cashTransferPageSchema);

export const getTransfer = cache(async (transferId: string) => {
  return await apiGet(`${TRANSFERS_API}/${uuidSchema.parse(transferId)}`, cashTransferSchema);
});

/** The tills at both ends of some transfers, by id: one read each, at most two a row (PG-7). One this
 * person can't view, or whose read failed, is left out. */
export async function readEnds(
  transfers: readonly Pick<CashTransfer, 'fromTillId' | 'toTillId'>[],
): Promise<ReadonlyMap<string, Till>> {
  const ids = new Set(transfers.flatMap(({ fromTillId, toTillId }) => [fromTillId, toTillId]));
  const tills = await Promise.all(
    [...ids].map(async (id) => {
      const till = await load(getTill(id));
      return till.ok ? ([[id, till.value]] as const) : [];
    }),
  );
  return new Map(tills.flat());
}

/** Whether a transfer needs somebody other than who asked. Only that person has to know, so nobody
 * else's page reads the setting. */
export async function readTransferSwitch(
  { status, requestedBy }: Pick<CashTransfer, 'status' | 'requestedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (status !== 'PENDING' || requestedBy !== userId) return 'on';
  return readMakerCheckerSwitch('cash_transfers', holder);
}

/** How many of the cash still moving from or to a till its page shows. */
export const MOVING_SHOWN = 20;

/** The cash still on its way from or to a till: what waits for a decision, and what waits to be
 * received. `null` where it can't be read. */
export async function movingCash(
  tillId: string,
): Promise<{ items: CashTransfer[]; more: boolean } | null> {
  const [approved, pending] = await Promise.all(
    (['APPROVED', 'PENDING'] as const).map((status) =>
      load(listTransfers({ status, tillId, page: 0, size: MOVING_SHOWN })),
    ),
  );
  if (!approved?.ok || !pending?.ok) return null;
  return {
    items: [...approved.value.items, ...pending.value.items],
    more: [approved.value, pending.value].some(({ page }) => page.totalItems > MOVING_SHOWN),
  };
}

const DESTINATIONS_READ = 100;

/** Where the cash of a till can go: the tills in use, the vault of its own branch first. */
export async function destinationChoices(
  from: Till,
  branchLabel: (branchId: string) => string,
): Promise<(Choices & { vaultId: string | null }) | null> {
  const read = await load(listTills({ status: 'ACTIVE', page: 0, size: DESTINATIONS_READ }));
  if (!read.ok) return null;
  const rank = (till: Till) =>
    till.branchId !== from.branchId ? 2 : till.kind === 'VAULT' ? 0 : 1;
  const tills = read.value.items
    .filter((till) => till.id !== from.id && till.currencyCode === from.currencyCode)
    .sort((a, b) => rank(a) - rank(b));
  return {
    options: tills.map((till) => ({
      value: till.id,
      label: `${till.name} · ${branchLabel(till.branchId)}`,
    })),
    truncated: read.value.page.totalItems > DESTINATIONS_READ,
    vaultId: tills.find((till) => rank(till) === 0)?.id ?? null,
  };
}
