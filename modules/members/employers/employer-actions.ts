'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, startInput, type Explained } from '../applications/draft-input';
import { EMPLOYERS_PATH } from './employer-rules';
import { changeFormSchema, employerWire, registerFormSchema } from './employer-schemas';

const PATH = '/api/v1/tenant/employers';

const VALUES_REFUSED: Explained = [
  'member.employer_value_invalid',
  "The name or a code has a character that isn't allowed. Type it again without copying it.",
];

const REGISTER_EXPLAINED: readonly Explained[] = [
  VALUES_REFUSED,
  [
    'member.employer_code_taken',
    'Another employer has this code.',
    { code: 'Another employer has this code.' },
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Look for it under Employers.',
  ],
];

const CHANGE_EXPLAINED: readonly Explained[] = [
  VALUES_REFUSED,
  [
    'member.employer_unchanged',
    'Nothing has changed. Change the name or the check-off code first.',
  ],
  ['member.employer_stale', 'This employer changed after you opened this page. Nothing was saved.'],
  [
    'member.employer_change_pending',
    'Another proposal for this employer is waiting for approval. Nothing was saved.',
  ],
  [
    'member.employer_not_changeable',
    "This registration was rejected or withdrawn, so it can't be changed.",
  ],
  ['idempotency_key_reused', 'Your first try was saved, without what you changed since.'],
];

const ACT_EXPLAINED: readonly Explained[] = [
  [
    'member.employer_stale',
    'This employer changed after you opened this page. Reload it and look again.',
  ],
  [
    'member.employer_change_pending',
    'Another proposal for this employer is waiting for approval. Reload the page to see it.',
  ],
  [
    'member.employer_not_changeable',
    "The employer's status has changed, so this can't be done. Reload the page.",
  ],
  ['member.employer_not_pending', 'Nothing is waiting for approval any more. Reload the page.'],
  ['member.employer_self_decision', 'You proposed this, so someone else must decide it.'],
  ['member.employer_not_proposer', 'Only the person who proposed this can withdraw it.'],
  [
    'member.employer_value_invalid',
    "The reason has a character that isn't allowed.",
    { reason: 'Type the reason again without copying it.' },
  ],
];

const recordFields = {
  idempotencyKey: z.uuid(),
  employerId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
};

/** Registers an employer, which waits for a second person. Its record opens. */
export async function registerEmployer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(registerFormSchema), formData, async (input) => {
      const registered = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            PATH,
            { code: input.values.code, ...employerWire(input.values) },
            input.idempotencyKey,
          ),
        );
      redirect(`${EMPLOYERS_PATH}/${registered.id}`);
    }),
    REGISTER_EXPLAINED,
  );
}

const changeInput = z
  .object({ ...recordFields, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(changeFormSchema)(input, context),
  }));

/** Proposes a new name and check-off code. Both are always sent: a check-off code left out would
 * be a proposal to remove it. */
export async function changeEmployer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(changeInput, formData, async (input) => {
      await apiPut(
        `${PATH}/${input.employerId}`,
        { row_version: input.rowVersion, ...employerWire(input.values) },
        input.idempotencyKey,
      );
      refresh();
      redirect(`${EMPLOYERS_PATH}/${input.employerId}`);
    }),
    CHANGE_EXPLAINED,
  );
}

const actInput = z.object(recordFields);

const act = async (
  verb: 'deactivate' | 'reactivate' | 'approve' | 'withdraw',
  formData: FormData,
): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(
        `${PATH}/${input.employerId}/${verb}`,
        { row_version: input.rowVersion },
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );

export async function deactivateEmployer(_previous: ActionResult | null, formData: FormData) {
  return act('deactivate', formData);
}

export async function reactivateEmployer(_previous: ActionResult | null, formData: FormData) {
  return act('reactivate', formData);
}

export async function approveEmployer(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawEmployer(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

const rejectInput = z.object({
  ...recordFields,
  // The platform takes one line.
  reason: z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(3, 'Give a reason of at least 3 characters.')
        .max(500, 'Keep the reason to 500 characters.'),
    ),
});

export async function rejectEmployer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${PATH}/${input.employerId}/reject`,
        { row_version: input.rowVersion, reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );
}
