'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { UUID_PATTERN, uuidSchema } from '@/lib/api/wire';
import {
  explainAll,
  formValues,
  startInput,
  type Explained,
} from '@/modules/members/applications/draft-input';
import { countBody, countSchema } from './count-form';
import { MY_TILL_PATH } from './my-till-rules';

const SESSIONS = '/api/v1/till-sessions';
const RELOAD = 'Reload the page.';
const NOT_YOURS: Explained = [
  'payments.till_session_not_teller',
  'You no longer hold this till, so only the person who does can do this.',
];
const DAY_NOT_OPEN: Explained = [
  'payments.business_day_not_open',
  'The business day is not open yet. Try again once it is.',
];

const openInput = startInput(
  z.object({ tillId: z.string().regex(UUID_PATTERN, 'Choose a till.') }),
);

/** Takes a till for today. */
export async function openTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(openInput, formData, async (input) => {
      await apiPost(`/api/v1/tills/${input.values.tillId}/sessions`, {}, input.idempotencyKey);
      redirect(MY_TILL_PATH);
    }),
    [
      DAY_NOT_OPEN,
      [
        'payments.till_in_session',
        'Somebody else has this till open.',
        { tillId: 'Somebody has this till open. Choose another.' },
      ],
      [
        'payments.till_closed',
        'This till was closed for good.',
        { tillId: 'This till was closed for good. Choose another.' },
      ],
      [
        'payments.teller_session_exists',
        `You already had a till today, and one person has one till a day. A supervisor can open that day again. ${RELOAD}`,
      ],
    ],
  );
}

const countInput = z
  .object({
    idempotencyKey: z.uuid(),
    sessionId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(countSchema(input.currencyCode, null))(input, context),
  }));

/** Says what the holder counted. A difference then waits for a supervisor. */
export async function countTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(countInput, formData, async (input) => {
      await apiPost(
        `${SESSIONS}/${input.sessionId}/count`,
        countBody(input.values),
        input.idempotencyKey,
      );
      redirect(MY_TILL_PATH);
    }),
    [
      NOT_YOURS,
      [
        'payments.reason_required',
        'The count differs from what the till should hold now. Say why.',
        { reason: 'Say why the count is different. The cash in the till may have moved since.' },
      ],
      [
        'payments.cash_count_invalid',
        "The count wasn't accepted. The institution's notes and coins may have changed: reload the page.",
      ],
      [
        'payments.till_session_not_open',
        'This till was counted already. Go back to My till to see it.',
      ],
      ['idempotency_key_reused', 'Your first count was saved. Go back to My till to see it.'],
    ],
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), sessionId: uuidSchema });

/** Drops the count, so that the till takes and gives cash again. */
export async function resumeTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${SESSIONS}/${input.sessionId}/resume`, {}, input.idempotencyKey),
    ),
    [
      NOT_YOURS,
      DAY_NOT_OPEN,
      [
        'payments.till_session_not_open',
        `The count can't be dropped any more: the difference was approved, or the day is over. ${RELOAD}`,
      ],
    ],
  );
}

export async function closeDay(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${SESSIONS}/${input.sessionId}/close`, {}, input.idempotencyKey),
    ),
    [
      NOT_YOURS,
      ['payments.till_not_empty', 'The till still holds cash. Send it to the vault first.'],
      ['payments.till_variance_pending', 'A supervisor has to decide on the difference first.'],
      ['payments.cash_count_outdated', 'Cash moved after the count. Count again before you close.'],
      ['payments.till_session_not_open', `This day was closed already. ${RELOAD}`],
    ],
  );
}
