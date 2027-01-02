'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues } from '@/modules/members/applications/draft-input';
import { decide, decisionExplained } from '../lending-acts';
import { capitalPath } from './capital-rules';
import { capitalBody, capitalFormSchema } from './capital-schemas';
import { CAPITAL_API } from './capital-service';

const proposeInput = z
  .object({
    idempotencyKey: z.uuid(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(capitalFormSchema(input.currencyCode))(input, context),
  }));

/** States the core capital on a day, and opens its record, where it waits for a second person. */
export async function proposeCapital(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(proposeInput, formData, async ({ values, idempotencyKey }) => {
      const { id } = z
        .object({ id: uuidSchema })
        .parse(await apiPost(CAPITAL_API, capitalBody(values), idempotencyKey));
      redirect(capitalPath(id));
    }),
    [
      [
        'lending.as_of_in_future',
        'The figure is for a day after the business date.',
        { asOf: 'Choose the business date or an earlier day.' },
      ],
      [
        'lending.pending_exists',
        'Another figure is waiting for approval. It must be decided or withdrawn first.',
      ],
      [
        'lending.field_invalid',
        'The amount or the note has a character that is not allowed. Type it again without copying it.',
      ],
      [
        'lending.business_date_missing',
        'The institution has no business date yet. Ask your administrator to open it.',
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Core capital.',
      ],
    ],
  );
}

const DECISION_EXPLAINED = decisionExplained('this figure');

export async function approveCapital(_previous: ActionResult | null, formData: FormData) {
  return decide(CAPITAL_API, 'approve', formData, DECISION_EXPLAINED);
}

export async function rejectCapital(_previous: ActionResult | null, formData: FormData) {
  return decide(CAPITAL_API, 'reject', formData, DECISION_EXPLAINED);
}

export async function withdrawCapital(_previous: ActionResult | null, formData: FormData) {
  return decide(CAPITAL_API, 'withdraw', formData, DECISION_EXPLAINED);
}
