'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues } from '@/modules/members/applications/draft-input';
import { payoutPath } from '../payouts/payout-rules';
import { explainPosting } from '../posting-failures';
import { findMember, NO_SUCH_MEMBER } from '../receipts/receipt-payer';
import { payCashSchema, payeeSchema } from './cash-out-form';
import { memberCashPath, memberSavingsPath } from './cash-out-rules';

const findInput = z
  .object({ values: z.string(), to: z.enum(['cash', 'savings']) })
  .transform((input, context) => ({ to: input.to, ...formValues(payeeSchema)(input, context) }));

/** Shows what one member is to be paid, or the savings they can take out. Their number goes in the search's body, and only their id in
 * the address. */
export async function findPayee(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(findInput, formData, async ({ memberNumber, to }) => {
    const found = await findMember(memberNumber);
    if (found !== null) redirect((to === 'savings' ? memberSavingsPath : memberCashPath)(found));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const payInput = z
  .object({
    idempotencyKey: z.uuid(),
    sessionId: uuidSchema,
    payoutId: uuidSchema,
    /** What lets the caller pay more than their own limit. */
    approvalId: uuidSchema.optional(),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(payCashSchema)(input, context),
  }));

const NOTHING_PAID = 'Nothing was recorded, so don’t give the cash.';

/** Pays a payout in cash from the caller's own till. It is final. */
export async function payCash(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(payInput, formData, async (input) => {
        await apiPost(
          `/api/v1/till-sessions/${input.sessionId}/payouts`,
          {
            payout_id: input.payoutId,
            ...(input.approvalId && { teller_approval_id: input.approvalId }),
          },
          input.idempotencyKey,
        );
        redirect(`${payoutPath(input.payoutId)}?paid=1`);
      }),
      [
        [
          'payments.till_cash_insufficient',
          `Your till holds less than this. ${NOTHING_PAID} Get cash from the vault first.`,
        ],
        [
          'payments.payout_wrong_status',
          `This was paid or changed since the page opened. ${NOTHING_PAID} Open the payout to see what happened.`,
        ],
        [
          'payments.till_session_not_open',
          `Your till is no longer open today. ${NOTHING_PAID} Go back to My till.`,
        ],
        [
          'payments.till_session_not_teller',
          `Only the person who holds this till pays with it. ${NOTHING_PAID}`,
        ],
        [
          'payments.till_not_for_members',
          `This is a vault. Members are paid at a teller’s till. ${NOTHING_PAID}`,
        ],
        [
          'payments.authority_limit_exceeded',
          `This is more than you may pay on your own. ${NOTHING_PAID} Ask for approval, or let a colleague with a higher limit pay it.`,
        ],
        [
          'payments.teller_approval_not_usable',
          `The approval can’t be used any more: it is good once, for this payout, until your till closes. ${NOTHING_PAID} Ask again.`,
        ],
      ],
    ),
    'the payment',
  );
}
