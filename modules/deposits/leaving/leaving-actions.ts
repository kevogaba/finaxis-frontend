'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { FAMILIES, familyInfo } from '../families';

const RELOAD = 'Reload the page.';
const EXPLAINED: readonly Explained[] = [
  ['deposits.refund_not_owed', `This was already sent again. ${RELOAD}`],
  ['deposits.offset_not_pending', `Somebody already decided this request. ${RELOAD}`],
  ['deposits.offset_self_decision', 'You asked for this, so someone else must decide it.'],
  ['deposits.offset_not_requester', 'Only the person who asked can take this request back.'],
];

const input = z.object({
  idempotencyKey: z.uuid(),
  family: z.enum(FAMILIES),
  id: uuidSchema,
});
const rejectionInput = input.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Say why, in at least 3 characters.')
    .max(500, 'Use at most 500 characters.'),
});

/** Sends a refund that never arrived once more. */
export async function payRefundAgain(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(input, formData, ({ family, id, idempotencyKey }) =>
    apiPost(`${familyInfo(family).refundsApi}/${id}/pay-again`, {}, idempotencyKey),
  );
  return explainPosting(
    explainAll(result, EXPLAINED),
    'this refund',
    "the product's posting rules",
  );
}

export async function rejectOffset(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectionInput, formData, ({ family, id, reason, idempotencyKey }) =>
      apiPost(`${familyInfo(family).offsetsApi}/${id}/reject`, { reason }, idempotencyKey),
    ),
    EXPLAINED,
  );
}

export async function withdrawOffset(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(input, formData, ({ family, id, idempotencyKey }) =>
      apiPost(`${familyInfo(family).offsetsApi}/${id}/withdraw`, {}, idempotencyKey),
    ),
    EXPLAINED,
  );
}
