import 'server-only';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';

const actInput = z.object({ idempotencyKey: z.uuid(), id: uuidSchema });
const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** The answers every decision of lending's set-up shares (`LendingDecisions`). `what` is the thing
 * decided, as in "You proposed these rules". */
export const decisionExplained = (what: string): readonly Explained[] => [
  ['lending.not_pending', 'It was already decided. Reload the page.'],
  ['lending.self_decision', `You proposed ${what}, so someone else must decide it.`],
  ['lending.not_proposer', 'Only the person who proposed it can withdraw it.'],
];

/** One act on a proposal, `{api}/{id}/{verb}`, for the dialogs of `ProposalDecision`. */
export async function decide(
  api: string,
  verb: string,
  formData: FormData,
  explained: readonly Explained[],
): Promise<ActionResult> {
  return explainAll(
    verb === 'reject'
      ? await runServerAction(rejectInput, formData, ({ id, reason, idempotencyKey }) =>
          apiPost(`${api}/${id}/reject`, { reason }, idempotencyKey),
        )
      : await runServerAction(actInput, formData, ({ id, idempotencyKey }) =>
          apiPost(`${api}/${id}/${verb}`, {}, idempotencyKey),
        ),
    explained,
  );
}
