'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { ANY_MONEY } from '../receipts/receipt-payer';
import { cashAmount } from '../transfers/transfer-form';
import { TELLER_APPROVALS_API } from './teller-approval-query';
import { tellerApprovalPath } from './teller-approval-rules';

const askInput = z
  .object({
    idempotencyKey: z.uuid(),
    sessionId: uuidSchema,
    memberId: uuidSchema,
    /** Set to pay this payout, whose member and amount the platform knows. */
    payoutId: uuidSchema.optional(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    amount: z.string(),
  })
  .superRefine(({ currencyCode, amount }, context) => {
    if (!cashAmount(currencyCode).safeParse(amount).success) {
      context.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the amount again.' });
    }
  });

/** Asks to take one member's cash, or to pay them, above the caller's own limit, at the till they
 * hold, and opens the request. No money moves. */
export async function askForApproval(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async (input) => {
      const asked = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            `/api/v1/till-sessions/${input.sessionId}/teller-approvals`,
            input.payoutId === undefined
              ? { operation: 'RECEIPT', member_id: input.memberId, amount: input.amount }
              : { operation: 'PAYOUT', payout_id: input.payoutId },
            input.idempotencyKey,
          ),
        );
      redirect(tellerApprovalPath(asked.id));
    }),
    [
      [
        'payments.teller_approval_not_needed',
        'Your limit covers this now, so no approval is needed. Go on with it.',
      ],
      ['payments.till_session_not_open', 'Your till is no longer open today. Go back to My till.'],
      ['payments.till_session_not_teller', 'Only the person who holds this till asks for it.'],
      ['payments.business_day_not_open', 'The business day is not open, so no cash moves.'],
      [
        'payments.payout_wrong_status',
        'This payout was paid or changed since the page opened. Open the payout to see what happened.',
      ],
      ...ANY_MONEY,
    ],
  );
}

const NOT_PENDING: Explained = [
  'payments.teller_approval_not_pending',
  'This was already decided or withdrawn, or the till’s day ended. Reload the page.',
];
const actInput = z.object({ idempotencyKey: z.uuid(), approvalId: uuidSchema });
const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(1, 'Enter a reason.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function approveTellerRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${TELLER_APPROVALS_API}/${input.approvalId}/approve`, {}, input.idempotencyKey),
    ),
    [
      NOT_PENDING,
      [
        'payments.teller_approval_self_decision',
        'You asked for this, so a colleague must approve it.',
      ],
      [
        'payments.authority_limit_exceeded',
        'This amount is above your own limit too. Ask somebody with a higher limit.',
      ],
    ],
  );
}

export async function rejectTellerRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${TELLER_APPROVALS_API}/${input.approvalId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      NOT_PENDING,
      ['payments.teller_approval_self_decision', 'You asked for this. Withdraw it instead.'],
    ],
  );
}

export async function withdrawTellerRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${TELLER_APPROVALS_API}/${input.approvalId}/withdraw`, {}, input.idempotencyKey),
    ),
    [
      NOT_PENDING,
      ['payments.teller_approval_not_requester', 'Only the person who asked can withdraw this.'],
    ],
  );
}
