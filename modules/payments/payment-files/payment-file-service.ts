import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load, type Loaded } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { SettlementAccount } from '../accounts/settlement-account-contract';
import { getAccount, listAccounts } from '../accounts/settlement-account-service';
import type { PayoutStatus } from '../payouts/payout-contract';
import { listPayouts } from '../payouts/payout-service';
import {
  paymentFilePageSchema,
  paymentFileSchema,
  type PaymentFile,
} from './payment-file-contract';
import { paymentFileListApi, PAYMENT_FILES_API, type PaymentFileQuery } from './payment-file-query';
import { channelOf, type Progress } from './payment-file-rules';

/** One page of files, the newest first. */
export const listPaymentFiles = (query: PaymentFileQuery) =>
  apiGet(paymentFileListApi(query), paymentFilePageSchema);

export const getPaymentFile = cache(async (fileId: string) => {
  return await apiGet(`${PAYMENT_FILES_API}/${uuidSchema.parse(fileId)}`, paymentFileSchema);
});

/** The accounts named by one page of files. */
export async function accountsOf(
  files: readonly PaymentFile[],
): Promise<ReadonlyMap<string, SettlementAccount>> {
  const reads = await Promise.all(
    [...new Set(files.map(({ accountId }) => accountId))].map((id) => load(getAccount(id))),
  );
  return new Map(reads.flatMap((read) => (read.ok ? [[read.value.id, read.value] as const] : [])));
}

export interface PayingAccounts {
  accounts: SettlementAccount[];
  truncated: boolean;
}

/** The accounts in use that have a layout for payment files: of one page of 100. */
export async function payingAccounts() {
  const read = await load(listAccounts({ status: 'APPROVED', page: 0, size: 100 }));
  if (!read.ok) return read;
  const { items, page } = read.value;
  const value: PayingAccounts = {
    accounts: items.filter(
      ({ kind, payoutLayoutId }) => channelOf(kind) !== null && payoutLayoutId !== null,
    ),
    truncated: page.totalItems > items.length,
  };
  return { ok: true as const, value };
}

/** How many of a file's payouts stand where. */
export async function readProgress(fileId: string): Promise<Loaded<Progress>> {
  const count = async (status: PayoutStatus) =>
    (await listPayouts({ batchId: fileId, status, page: 0, size: 1 })).page.totalItems;
  const read = await load(
    Promise.all([count('APPROVED'), count('ISSUED'), count('CONFIRMED'), count('FAILED')]),
  );
  if (!read.ok) return read;
  const [waiting, sent, paid, failed] = read.value;
  return { ok: true, value: { waiting, sent, paid, failed } };
}

/** Whether a file needs somebody other than who made it. Only they have to know, so nobody else's
 * page reads the setting. */
export async function readPaymentFileSwitch(
  file: Pick<PaymentFile, 'status' | 'proposedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (file.status !== 'PENDING' || file.proposedBy !== userId) return 'on';
  return readMakerCheckerSwitch('payout_batches', holder);
}
