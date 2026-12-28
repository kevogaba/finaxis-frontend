import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { payoutPageSchema, payoutSchema, type Payout } from './payout-contract';
import { payoutListApi, PAYOUTS_API, type PayoutQuery } from './payout-query';
import { paidByTeller } from './payout-rules';

/** One page of payouts, the newest first. */
export const listPayouts = (query: PayoutQuery) => apiGet(payoutListApi(query), payoutPageSchema);

/** Savings a teller can pay in cash now, one member's or everybody's: among the newest 100 cash
 * payouts that wait, because the platform's list can't be asked for these alone (PG-22). */
export async function savingsToPay(memberId?: string) {
  const { items, page } = await listPayouts({
    ...{ channel: 'CASH', status: 'PENDING', page: 0, size: 100 },
    ...(memberId && { memberId }),
  });
  return { payouts: items.filter(paidByTeller), capped: page.totalItems > items.length };
}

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
