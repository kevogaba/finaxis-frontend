'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { refuse } from '@/lib/refuse';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { cashAmount, sendCashBody, sendCashSchema } from './transfer-form';
import { TRANSFERS_API } from './transfer-query';
import { transferPath } from './transfer-rules';

const RELOAD = 'Reload the page.';
const currencyCode = z.string().regex(/^[A-Z]{3}$/);

/** Why an end of a transfer can't take part now. */
const ENDS: readonly Explained[] = [
  ['payments.till_closed', 'One of these tills was closed for good.'],
  [
    'payments.till_cash_insufficient',
    'The till the cash leaves holds less than this now.',
    { amount: 'The till holds less than this now.' },
  ],
  [
    'payments.till_limit_exceeded',
    'This would put more cash in the other till than it may hold.',
    { amount: 'The other till has no room for this much.' },
  ],
  ['payments.business_day_not_open', "The business day is not open, so cash can't move."],
];
const NOT_PENDING: Explained = [
  'payments.cash_transfer_not_pending',
  `This was already decided or withdrawn. ${RELOAD}`,
];
const NOT_APPROVED: Explained = [
  'payments.cash_transfer_not_approved',
  `This was already received or called off. ${RELOAD}`,
];

const askInput = z
  .object({ idempotencyKey: z.uuid(), fromTillId: uuidSchema, currencyCode, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(sendCashSchema(input.currencyCode, null))(input, context),
  }));

/** Asks to send cash out of the till the caller holds. The cash stays there until it is received. */
export async function askTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async (input) => {
      const asked = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            TRANSFERS_API,
            sendCashBody(input.fromTillId, input.values),
            input.idempotencyKey,
          ),
        );
      redirect(transferPath(asked.id));
    }),
    [
      ...ENDS,
      [
        'payments.till_session_not_open',
        'Your till is not open, or its difference still waits for a decision. Go back to My till.',
      ],
      [
        'payments.till_session_not_teller',
        'You no longer hold this till. Only the person who holds it sends its cash.',
      ],
      [
        'payments.cash_transfer_invalid',
        "This till can't take the cash.",
        { toTillId: 'Choose another till of the same currency.' },
      ],
      [
        'idempotency_key_reused',
        'Your first try was sent, without what you changed since. Look for it under Tills and cash.',
      ],
    ],
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), transferId: uuidSchema });
const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function approveTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${TRANSFERS_API}/${input.transferId}/approve`, {}, input.idempotencyKey),
    ),
    [
      ...ENDS,
      NOT_PENDING,
      [
        'payments.cash_transfer_self_decision',
        'You asked for this, so someone else must approve it.',
      ],
      [
        'payments.authority_limit_exceeded',
        'This amount is above what you may approve. Ask somebody with a higher limit.',
      ],
      [
        'payments.till_session_not_open',
        "Nobody holds the till the cash leaves now, or its difference still waits, so it can't be approved.",
      ],
    ],
  );
}

export async function rejectTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `${TRANSFERS_API}/${input.transferId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      NOT_PENDING,
      ['payments.cash_transfer_self_decision', 'You asked for this. Withdraw it instead.'],
    ],
  );
}

export async function withdrawTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${TRANSFERS_API}/${input.transferId}/withdraw`, {}, input.idempotencyKey),
    ),
    [
      NOT_PENDING,
      ['payments.cash_transfer_not_requester', 'Only the person who asked can withdraw this.'],
    ],
  );
}

export async function cancelTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `${TRANSFERS_API}/${input.transferId}/cancel`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [NOT_APPROVED],
  );
}

const receiveInput = actInput
  .extend({ currencyCode, countedAmount: z.string() })
  .transform((input, context) => {
    const counted = cashAmount(input.currencyCode).safeParse(input.countedAmount);
    if (counted.success) return { ...input, countedAmount: counted.data };
    return refuse(
      context,
      ...counted.error.issues.map(({ message }) => ({ path: ['countedAmount'], message })),
    );
  });

/** Takes the cash in, exactly as it was sent. Both tills and the ledger move now. */
export async function receiveTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(receiveInput, formData, (input) =>
        apiPost(
          `${TRANSFERS_API}/${input.transferId}/receive`,
          { counted_amount: input.countedAmount },
          input.idempotencyKey,
        ),
      ),
      [
        ...ENDS.filter(([code]) => code !== 'payments.business_day_not_open'),
        NOT_APPROVED,
        [
          'payments.cash_transfer_miscounted',
          'This is not the amount that was sent, so nothing moved.',
          {
            countedAmount:
              'Not what was sent. Count again, or have a supervisor call the transfer off.',
          },
        ],
        [
          'payments.till_session_not_open',
          'Your till is not open today, or the sender’s count is not settled. Nothing moved.',
        ],
        ['payments.till_session_not_teller', 'Only the person who holds this till receives cash.'],
        ['payments.cash_transfer_same_holder', 'You sent this cash, so someone else receives it.'],
      ],
    ),
    'the cash',
  );
}
