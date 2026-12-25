'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from './draft-input';
import { identifierInSentence, submissionRefusal } from './readiness-rules';

const EXPLAINED: readonly Explained[] = [
  [
    'member.stale',
    'This application changed after you opened this page. Nothing was done. Close this and reload the page.',
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
  [
    'member.not_withdrawable',
    'This application has moved on, so it can no longer be withdrawn. Close this and reload the page.',
  ],
];

const actInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  /** The version the page showed: an act on another one is refused. */
  rowVersion: z.coerce.number().int().min(0),
});
const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const SUBMIT_EXPLAINED: readonly Explained[] = [
  ...EXPLAINED,
  ['member.not_author', 'Only the person who started this application can submit it.'],
  [
    'member.not_draft',
    'This application was already submitted or closed. Close this and reload the page.',
  ],
];

/** Sends a draft for checking, by its author. The platform refuses with the first thing it lacks. */
export async function submitApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(actInput, formData, (input) =>
    apiPost(
      `/api/v1/members/${input.memberId}/submit`,
      { row_version: input.rowVersion },
      input.idempotencyKey,
    ),
  );
  if (result.ok || !result.code) return result;
  if (result.code === 'member.identifier_duplicate') {
    const label = result.field === undefined ? null : identifierInSentence(result.field);
    return {
      ...result,
      formError: `Another member already has ${label === null ? 'one of these numbers' : `this ${label}`}. Nothing was submitted. Check the number, or search for them under Find a member.`,
    };
  }
  const lacks = submissionRefusal(result.code, result.field);
  return lacks === null ? explainAll(result, SUBMIT_EXPLAINED) : { ...result, formError: lacks };
}

const CHECKS_EXPLAINED: readonly Explained[] = [
  ...EXPLAINED,
  [
    'member.verifier_is_maker',
    'You started or submitted this application, so somebody else has to check it.',
  ],
  [
    'member.not_submitted',
    'This application is no longer waiting for its identity checks. Close this and reload the page.',
  ],
];

/** Says that every identity number was verified: the application then waits for a decision. */
export async function completeChecks(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(actInput, formData, (input) =>
    apiPost(
      `/api/v1/members/${input.memberId}/complete-verification`,
      { row_version: input.rowVersion },
      input.idempotencyKey,
    ),
  );
  if (!result.ok && result.code === 'member.identifier_not_verified') {
    const label = result.field === undefined ? null : identifierInSentence(result.field);
    return {
      ...result,
      formError: `${label === null ? 'An identity number' : `The ${label}`} is not verified yet. Check it under Identity and contacts first.`,
    };
  }
  return explainAll(result, CHECKS_EXPLAINED);
}

/** Gives up a draft or an approved application. It can't be opened again. */
export async function withdrawApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `/api/v1/members/${input.memberId}/withdraw`,
        { row_version: input.rowVersion, reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}
