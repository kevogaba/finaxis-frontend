'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { cashAmount } from '../transfers/transfer-form';
import { movementBody, movementFormSchema, REFERENCE_MAX } from './movement-form';
import { MOVEMENTS_API } from './movement-query';
import { movementPath } from './movement-rules';

const RELOAD = 'Reload the page.';
const NOTHING = 'Nothing moved.';
const currencyCode = z.string().regex(/^[A-Z]{3}$/);

const TRANSIT: Explained = [
  'payments.transit_not_mapped',
  'The account mapping sets of these two places don’t agree on where money on its way is kept (the role “money in transit”). Ask whoever keeps the accounts to map it to one account in both.',
];
const MAPPING =
  "The institution hasn't chosen the account mapping set for payments. Ask an administrator to set it under Settings.";
const NOT_PENDING: Explained = [
  'payments.cash_transfer_not_pending',
  `This was already decided or withdrawn. ${RELOAD}`,
];
const HELD: readonly Explained[] = [
  [
    'payments.till_session_not_open',
    `Nobody has the vault open today, so its cash can’t move. ${NOTHING}`,
  ],
  [
    'payments.till_session_not_teller',
    `Only the person who holds the vault moves its cash. ${NOTHING}`,
  ],
  ['payments.till_cash_insufficient', `The vault holds less than this now. ${NOTHING}`],
  [
    'payments.till_limit_exceeded',
    `This would put more cash in the vault than it may hold. ${NOTHING}`,
  ],
];

const askInput = z
  .object({ idempotencyKey: z.uuid(), currencyCode, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(movementFormSchema(input.currencyCode))(input, context),
  }));

/** Asks to move money. It stays where it is until somebody else approves and it is sent. */
export async function askMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async (input) => {
      const asked = z
        .object({ id: uuidSchema })
        .parse(await apiPost(MOVEMENTS_API, movementBody(input.values), input.idempotencyKey));
      redirect(movementPath(asked.id));
    }),
    [
      TRANSIT,
      [
        'payments.cash_transfer_invalid',
        'One of these places is no longer in use, or the day has passed. Reload the page and choose again.',
      ],
      ['payments.mapping_set_missing', MAPPING],
      ['payments.business_day_not_open', "The business day is not open, so this can't be asked."],
      [
        'idempotency_key_reused',
        'Your first try was sent, without what you changed since. Look for it under Tills and cash.',
      ],
    ],
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), movementId: uuidSchema });
const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const post = (movementId: string, act: string, body: Record<string, unknown>, key: string) =>
  apiPost(`${MOVEMENTS_API}/${movementId}/${act}`, body, key);

export async function approveMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, ({ movementId, idempotencyKey }) =>
      post(movementId, 'approve', {}, idempotencyKey),
    ),
    [
      TRANSIT,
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
        'payments.cash_transfer_invalid',
        "One of these places is no longer in use, so this can't be approved. Reject it instead.",
      ],
      ['payments.mapping_set_missing', MAPPING],
    ],
  );
}

export async function rejectMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reasonInput, formData, ({ movementId, reason, idempotencyKey }) =>
      post(movementId, 'reject', { reason }, idempotencyKey),
    ),
    [
      NOT_PENDING,
      ['payments.cash_transfer_self_decision', 'You asked for this. Withdraw it instead.'],
    ],
  );
}

export async function withdrawMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, ({ movementId, idempotencyKey }) =>
      post(movementId, 'withdraw', {}, idempotencyKey),
    ),
    [
      NOT_PENDING,
      ['payments.cash_transfer_not_requester', 'Only the person who asked can withdraw this.'],
    ],
  );
}

const sendInput = actInput.extend({
  reference: z
    .string()
    .trim()
    .max(REFERENCE_MAX, `Keep the reference to ${REFERENCE_MAX} characters.`),
});

/** Records that the money left. It is on its way until it is confirmed at the other end. */
export async function sendMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(sendInput, formData, ({ movementId, reference, idempotencyKey }) =>
        post(movementId, 'send', { external_reference: reference || null }, idempotencyKey),
      ),
      [
        ...HELD,
        TRANSIT,
        ['payments.cash_transfer_not_approved', `This was already sent or called off. ${RELOAD}`],
      ],
    ),
    'this movement',
  );
}

const receiveInput = actInput
  .extend({
    currencyCode,
    statementLineId: z.string().optional(),
    countedAmount: z.string().optional(),
  })
  .transform((input, context) => {
    const { movementId, idempotencyKey, statementLineId, countedAmount = '' } = input;
    if (statementLineId !== undefined) {
      if (uuidSchema.safeParse(statementLineId).success) {
        return { movementId, idempotencyKey, arrival: { statement_line_id: statementLineId } };
      }
      const message = 'Choose the line of the statement that shows it.';
      context.addIssue({ code: 'custom', path: ['statementLineId'], message });
      return z.NEVER;
    }
    const counted = cashAmount(input.currencyCode).safeParse(countedAmount);
    if (counted.success) {
      return { movementId, idempotencyKey, arrival: { counted_amount: counted.data } };
    }
    for (const { message } of counted.error.issues) {
      context.addIssue({ code: 'custom', path: ['countedAmount'], message });
    }
    return z.NEVER;
  });

/** Confirms that all of it arrived: counted into a vault, or shown by the account's statement. */
export async function receiveMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(receiveInput, formData, ({ movementId, arrival, idempotencyKey }) =>
        post(movementId, 'receive', arrival, idempotencyKey),
      ),
      [
        ...HELD,
        TRANSIT,
        ['payments.cash_transfer_not_sent', `This already arrived or was called off. ${RELOAD}`],
        [
          'payments.cash_transfer_miscounted',
          'This is not the amount that was sent, so nothing moved.',
          { countedAmount: 'Not what was sent. Count again, or have a supervisor call it off.' },
        ],
        [
          'payments.cash_transfer_not_on_statement',
          `This line can’t show this money any more: something else explains it. ${RELOAD}`,
        ],
      ],
    ),
    'this movement',
  );
}

/** Calls a movement off. One that was sent goes back where it left. */
export async function cancelMovement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    explainPosting(
      await runServerAction(reasonInput, formData, ({ movementId, reason, idempotencyKey }) =>
        post(movementId, 'cancel', { reason }, idempotencyKey),
      ),
      'this movement',
    ),
    [
      ...HELD,
      ['payments.cash_transfer_not_approved', `This already arrived or was called off. ${RELOAD}`],
      [
        'accounting.journal_self_reversal',
        'You sent this money, so somebody else must call it off. Nothing moved.',
      ],
    ],
  );
}
