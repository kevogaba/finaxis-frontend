'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { toQueryString } from '@/lib/api/query-string';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import {
  importFormSchema,
  joinBody,
  joinFormSchema,
  readPeopleList,
  shortJoinSchema,
  TOO_MANY_PEOPLE,
} from './remittance-form';
import { REMITTANCES_API } from './remittance-query';
import { remittancePath } from './remittance-rules';

const NOTHING = 'Nothing was imported.';
const NOBODY = 'Nobody was credited.';
const RELOAD = 'Reload the page.';
const NOT_TEXT: Explained[1] = `This file can't be read as a list of deductions. ${NOTHING}`;
const OTHER_FILE = { file: 'Choose the file the employer sent.' };
const DAY: Explained = [
  'payments.business_day_not_open',
  `The business day is not open. ${NOBODY} Try again once the next day opens.`,
];
const MOVED_ON: Explained = [
  'payments.checkoff_remittance_wrong_status',
  `Somebody has decided on this file already, or it isn't read yet. ${RELOAD}`,
];

const importInput = z
  .object({
    ...{ idempotencyKey: z.uuid(), cycleId: uuidSchema },
    ...{ values: z.string(), file: z.instanceof(File) },
  })
  .transform(({ values, file, ...input }, context) => ({
    ...input,
    values: formValues(z.preprocess((form) => ({ ...(form as object), file }), importFormSchema))(
      { values },
      context,
    ),
  }));

/** Imports what an employer deducted and opens it. The platform reads the file afterwards. */
export async function importRemittance(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(importInput, formData, async ({ cycleId, values, idempotencyKey }) => {
      const { id } = z.object({ id: uuidSchema }).parse(
        await apiPostFile(
          `${REMITTANCES_API}${toQueryString({
            checkoff_cycle_id: cycleId,
            file_profile_id: values.layoutId,
          })}`,
          // The platform takes one type, whatever the browser calls the file's.
          new File([values.file], 'deductions', { type: 'application/octet-stream' }),
          idempotencyKey,
        ),
      );
      redirect(remittancePath(cycleId, id));
    }),
    [
      [
        'payments.checkoff_remittance_duplicate',
        `This file was imported for this month before. ${NOTHING}`,
        { file: 'Imported before.' },
      ],
      [
        'payments.checkoff_remittance_waiting',
        `Another file of this month isn't finished yet. ${NOTHING} Finish or withdraw that one first.`,
      ],
      [
        'payments.checkoff_wrong_status',
        `This month takes no file now: it has no list, or it is closed. ${NOTHING}`,
      ],
      [
        'payments.file_profile_not_usable',
        `This layout is no longer in use. ${NOTHING}`,
        { layoutId: 'No longer in use.' },
      ],
      ['document_store.content_mismatch', NOT_TEXT, OTHER_FILE],
      ['document_store.type_not_allowed', NOT_TEXT, OTHER_FILE],
      ['document_store.empty', `This file is empty. ${NOTHING}`, { file: 'Choose another file.' }],
      [
        'document_store.unavailable',
        `Files can't be saved right now. ${NOTHING} Try again in a few minutes.`,
      ],
      ['request_body_too_large', `This file is too large. ${NOTHING}`, { file: 'Too large.' }],
      ['idempotency_key_reused', "Your first try was imported. Look for it on the month's page."],
    ],
  );
}

const joinInput = z
  .object({
    ...{ idempotencyKey: z.uuid(), cycleId: uuidSchema, remittanceId: uuidSchema },
    ...{ covers: z.enum(['yes', 'no']), values: z.string() },
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(input.covers === 'yes' ? joinFormSchema : shortJoinSchema)(input, context),
  }));

/** Whom the platform refused, as the list names them: it answers with their place in what was sent. */
function refusedPerson(result: ActionResult, formData: FormData): string | null {
  if (result.ok || result.code !== 'payments.checkoff_unpaid_invalid') return null;
  const place = /^unpaid\[(\d+)\]$/.exec(result.field ?? '')?.[1];
  const parsed = joinInput.safeParse(Object.fromEntries(formData));
  if (place === undefined || !parsed.success) return null;
  return readPeopleList(parsed.data.values.people).people[Number(place)]?.payrollNumber ?? null;
}

/** Joins the file to the employer's payment. Where that covers the file everybody is credited, else a
 * second person decides on who stays unpaid. */
export async function joinPayment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    joinInput,
    formData,
    async ({ cycleId, remittanceId, covers, values, idempotencyKey }) => {
      await apiPost(
        `${REMITTANCES_API}/${remittanceId}/submit`,
        joinBody(values, covers === 'yes'),
        idempotencyKey,
      );
      redirect(remittancePath(cycleId, remittanceId));
    },
  );
  const person = refusedPerson(result, formData);
  return explainAll(result, [
    [
      'payments.checkoff_total_mismatch',
      `What the file says, less what you say wasn't paid, is not what the employer paid. ${NOBODY}`,
      { people: 'What is not paid must be exactly the difference.' },
    ],
    [
      'payments.checkoff_unpaid_invalid',
      `${person === null ? 'Somebody on the list' : `Payroll number ${person}`} can't be left unpaid as you say. ${NOBODY}`,
      {
        people:
          'Each person must have a deduction in the file, be named once, and not for more than the file says.',
      },
    ],
    [
      'payments.checkoff_receipt_invalid',
      `This payment can't be used: it was undone, or it is of another employer. ${NOBODY}`,
      { receiptId: 'Choose another payment.' },
    ],
    [
      'payments.checkoff_receipt_used',
      `This payment explains another file already. ${NOBODY}`,
      { receiptId: 'Choose another payment.' },
    ],
    [
      'payments.receipt_reversal_already_requested',
      `Somebody asked to undo this payment. ${NOBODY} Wait for that to be decided.`,
      { receiptId: 'Somebody asked to undo it.' },
    ],
    ['request_body_too_large', TOO_MANY_PEOPLE, { people: 'Too many people.' }],
    MOVED_ON,
    DAY,
    ['idempotency_key_reused', `Your first try was sent. ${RELOAD}`],
  ]);
}

const actInput = z.object({ idempotencyKey: z.uuid(), remittanceId: uuidSchema });

async function act(
  formData: FormData,
  name: 'approve' | 'withdraw' | 'credit',
): Promise<ActionResult> {
  return await runServerAction(actInput, formData, ({ remittanceId, idempotencyKey }) =>
    apiPost(`${REMITTANCES_API}/${remittanceId}/${name}`, {}, idempotencyKey),
  );
}

const OWN: Explained = [
  'payments.checkoff_remittance_self_decision',
  'You said who stays unpaid, so somebody else must decide on it.',
];

/** Approves who stays unpaid, so that everybody else is credited. */
export async function approveRemittance(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'approve'), [OWN, MOVED_ON, DAY]);
}

export async function rejectRemittance(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      actInput.extend({
        reason: z.string().trim().min(1, 'Say why.').max(500, 'At most 500 characters.'),
      }),
      formData,
      ({ remittanceId, reason, idempotencyKey }) =>
        apiPost(`${REMITTANCES_API}/${remittanceId}/reject`, { reason }, idempotencyKey),
    ),
    [OWN, MOVED_ON],
  );
}

export async function withdrawRemittance(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'withdraw'), [
    [
      'payments.checkoff_remittance_not_proposer',
      'Only the person who said who stays unpaid can withdraw this now.',
    ],
    MOVED_ON,
  ]);
}

/** Has the crediting go on where it stopped. */
export async function resumeCrediting(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'credit'), [
    ['payments.checkoff_remittance_wrong_status', `Everybody is credited already. ${RELOAD}`],
    DAY,
  ]);
}
