'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { decide, decisionExplained } from '../lending-acts';
import { policyPath } from './policy-rules';
import { policyBody, policyFormSchema } from './policy-schemas';
import { POLICIES_API } from './policy-service';

const COMMITTEE =
  'The law your institution is under may ask the credit committee to decide on every loan. Check that it does, for all loans of every amount.';

/** What the platform checks when rules are proposed, and again when they are approved. */
const POLICY_EXPLAINED: readonly Explained[] = [
  [
    'lending.effective_from_past',
    'The start date is before the business date.',
    { effectiveFrom: 'Choose the business date or a later day.' },
  ],
  [
    'lending.effective_from_too_far',
    'The start date is more than a year after the business date.',
    { effectiveFrom: 'Choose a day within a year of the business date.' },
  ],
  [
    'lending.starts_before_predecessor',
    'The approved rules with this code start on this day or later.',
    { effectiveFrom: 'Choose a day after the approved rules start.' },
  ],
  [
    'lending.policy_stages_invalid',
    `These stages can't be used. ${COMMITTEE}`,
    { stages: COMMITTEE },
  ],
  [
    'lending.field_invalid',
    'The name or the code has a character that is not allowed. Type it again without copying it.',
  ],
  [
    'lending.pending_exists',
    'Other rules with this code are waiting for approval. They must be decided or withdrawn first.',
  ],
  [
    'lending.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'regulatory.binding_missing',
    'The institution has no regulatory pack on the start date. Ask your platform administrator.',
  ],
  [
    'regulatory.parameter_missing',
    "The regulatory pack doesn't say whether a credit committee is required. Ask your platform administrator to add it.",
  ],
  [
    'regulatory.pack_version_missing',
    'The regulatory pack has no version for the start date. Ask your platform administrator to add one.',
  ],
];

const proposeInput = z
  .object({
    idempotencyKey: z.uuid(),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(policyFormSchema(input.currencyCode))(input, context),
  }));

/** Proposes a whole version of the rules with a code, the first one or the next. Its record opens. */
export async function proposePolicy(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(proposeInput, formData, async ({ values, idempotencyKey }) => {
      const { id } = z
        .object({ id: uuidSchema })
        .parse(await apiPost(POLICIES_API, policyBody(values), idempotencyKey));
      redirect(policyPath(id));
    }),
    [
      ...POLICY_EXPLAINED,
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Approval rules.',
      ],
    ],
  );
}

const DECISION_EXPLAINED: readonly Explained[] = [
  // Nothing on these dialogs can correct a field, so the messages say what is wrong with the rules.
  ...POLICY_EXPLAINED.map(([code, message]): Explained => [code, message]),
  ...decisionExplained('this version'),
];

export async function approvePolicy(_previous: ActionResult | null, formData: FormData) {
  return decide(POLICIES_API, 'approve', formData, DECISION_EXPLAINED);
}

export async function rejectPolicy(_previous: ActionResult | null, formData: FormData) {
  return decide(POLICIES_API, 'reject', formData, DECISION_EXPLAINED);
}

export async function withdrawPolicy(_previous: ActionResult | null, formData: FormData) {
  return decide(POLICIES_API, 'withdraw', formData, DECISION_EXPLAINED);
}
