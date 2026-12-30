import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { payoutPageSchema, payoutSchema, type Payout } from './payout-contract';
import { payoutListApi, PAYOUTS_API, type PayoutQuery } from './payout-query';

/** One page of payouts, the newest first. */
export const listPayouts = (query: PayoutQuery) => apiGet(payoutListApi(query), payoutPageSchema);

export const getPayout = cache(async (payoutId: string) => {
  return await apiGet(`${PAYOUTS_API}/${uuidSchema.parse(payoutId)}`, payoutSchema);
});

/** Whether a payout needs somebody other than who released the money. Only they have to know, so
 * nobody else's page reads the setting. */
export async function readPayoutSwitch(
  payout: Pick<Payout, 'status' | 'requestedBy'>,
  userId: string,
  holder: PermissionHolder,
): Promise<SwitchState> {
  if (payout.status !== 'PENDING' || payout.requestedBy !== userId) return 'on';
  return readMakerCheckerSwitch('payout_batches', holder);
}
