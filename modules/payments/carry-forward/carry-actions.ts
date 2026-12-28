'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll } from '@/modules/members/applications/draft-input';
import { CARRIED_KINDS } from './carry-contract';
import { CARRIED_API, carryBody } from './carry-rules';

const carryInput = z.object({
  idempotencyKey: z.uuid(),
  kind: z.enum(CARRIED_KINDS),
  id: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason under 500 characters.'),
});

/** Lets today end without one thing. It is asked again tomorrow. */
export async function leaveForTomorrow(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(carryInput, formData, ({ kind, id, reason, idempotencyKey }) =>
      apiPost(CARRIED_API, carryBody({ kind, id }, reason), idempotencyKey),
    ),
    [
      [
        'payments.carry_forward_not_needed',
        'It doesn’t hold the day open any more, or somebody gave a reason already. Reload the page.',
      ],
      ['payments.business_day_not_open', 'The business day isn’t open, so nothing was changed.'],
    ],
  );
}
