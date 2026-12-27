'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { TILL_KINDS } from './till-contract';
import { newTillBody, newTillSchema, settingsBody, tillSettingsSchema } from './till-form';
import { tillPath } from './till-rules';

const TILLS = '/api/v1/tills';
const RELOAD = 'Reload the page.';
const CLOSED: Explained = ['payments.till_closed', `This till was closed for good. ${RELOAD}`];

const SETTINGS_EXPLAINED: readonly Explained[] = [
  ['payments.name_invalid', "The name wasn't accepted.", { name: 'Choose another name.' }],
  [
    'payments.till_invalid',
    "Something here wasn't accepted. Check the code and the most cash it may hold.",
  ],
  CLOSED,
];

/** The empty text stands for a currency this person's page couldn't read. */
const currencyCode = z
  .string()
  .regex(/^([A-Z]{3})?$/)
  .transform((value) => value || null);

const createInput = z
  .object({ idempotencyKey: z.uuid(), currencyCode, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(newTillSchema(input.currencyCode))(input, context),
  }));

/** Adds an empty till or vault, which can be used at once. Its record opens. */
export async function createTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(createInput, formData, async (input) => {
      const created = z
        .object({ id: uuidSchema })
        .parse(await apiPost(TILLS, newTillBody(input.values), input.idempotencyKey));
      redirect(tillPath(created.id));
    }),
    [
      ...SETTINGS_EXPLAINED,
      [
        'payments.till_code_taken',
        'Another till has this code, or had it before it was closed.',
        { code: 'This code was already used. Choose another.' },
      ],
      [
        'payments.vault_exists',
        'This branch already has a vault, and it can have only one.',
        { kind: 'The branch has a vault already. Choose Till, or another branch.' },
      ],
      [
        'payments.till_branch_not_active',
        "The branch isn't active.",
        { branchId: "This branch isn't active. Choose another." },
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Tills and cash.',
      ],
    ],
  );
}

const updateInput = z
  .object({
    idempotencyKey: z.uuid(),
    tillId: uuidSchema,
    rowVersion: z.coerce.number().int().min(0),
    kind: z.enum(TILL_KINDS),
    currencyCode,
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(tillSettingsSchema(input.currencyCode, input.kind))(input, context),
  }));

/** Changes a till's name and limit at once. */
export async function updateTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(updateInput, formData, async (input) => {
      await apiPut(
        `${TILLS}/${input.tillId}`,
        { row_version: input.rowVersion, ...settingsBody(input.values) },
        input.idempotencyKey,
      );
      redirect(tillPath(input.tillId));
    }),
    [
      ...SETTINGS_EXPLAINED,
      [
        'payments.till_stale',
        'This till changed after you opened this page, which happens each time cash moves. Nothing was saved.',
      ],
      ['idempotency_key_reused', 'Your first try was saved, without what you changed since.'],
    ],
  );
}

const closeInput = z.object({ idempotencyKey: z.uuid(), tillId: uuidSchema });

export async function closeTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(closeInput, formData, (input) =>
      apiPost(`${TILLS}/${input.tillId}/close`, {}, input.idempotencyKey),
    ),
    [
      CLOSED,
      ['payments.till_not_empty', 'The till still holds cash. Send it to the vault first.'],
      [
        'payments.till_in_session',
        'Somebody holds this till now. It can be closed once their day is closed.',
      ],
      [
        'payments.till_in_use',
        'Cash is still on its way from or to this till. Receive it or call it off first.',
      ],
    ],
  );
}

const sessionInput = z.object({ idempotencyKey: z.uuid(), sessionId: uuidSchema });

/** Books the difference a till was counted with. The till then holds what was counted. */
export async function approveDifference(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(sessionInput, formData, (input) =>
        apiPost(
          `/api/v1/till-sessions/${input.sessionId}/variance/approve`,
          {},
          input.idempotencyKey,
        ),
      ),
      [
        [
          'payments.till_variance_self_decision',
          'You hold this till, so someone else must decide the difference.',
        ],
        [
          'payments.till_variance_not_pending',
          `No difference waits here any more. It was decided, or the till is being counted again. ${RELOAD}`,
        ],
        [
          'payments.cash_count_outdated',
          'Cash moved after the till was counted. Ask the person who holds it to count again.',
        ],
      ],
    ),
    'the difference',
  );
}

const reopenInput = sessionInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** Opens a day that was closed again, for the person who held the till. */
export async function reopenDay(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reopenInput, formData, (input) =>
      apiPost(
        `/api/v1/till-sessions/${input.sessionId}/reopen`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      CLOSED,
      ['payments.till_session_self_reopen', 'You held this till, so someone else must reopen it.'],
      [
        'payments.till_session_not_open',
        `This day can't be opened again: it is open already, or its date has passed. ${RELOAD}`,
      ],
      [
        'payments.till_in_session',
        'Somebody else holds this till now, so the earlier day stays closed.',
      ],
      [
        'payments.business_day_not_open',
        'The business day is not open, so no till can be opened again.',
      ],
    ],
  );
}
