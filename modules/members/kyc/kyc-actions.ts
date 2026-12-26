'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '../applications/draft-input';
import {
  identifierInSentence,
  recordedProblem,
  setupProblem,
} from '../applications/readiness-rules';

const RELOAD = 'Close this and reload the page.';
const EXPLAINED: readonly Explained[] = [
  ['member.kyc_review_not_due', `This review was already submitted or done. ${RELOAD}`],
  ['member.kyc_review_not_pending', `This review was already decided or taken back. ${RELOAD}`],
  ['member.kyc_review_stale', `The review changed since you opened it. ${RELOAD}`],
  [
    'member.kyc_review_not_allowed',
    'Only an active, dormant or suspended member is reviewed, and this one no longer is.',
  ],
  [
    'member.kyc_review_not_submitter',
    'Only the person who submitted this review can take it back.',
  ],
  [
    'member.kyc_review_checker_is_submitter',
    'You submitted this review, so somebody else has to decide on it.',
  ],
  [
    'member.change_pending',
    'A change to this member is waiting for a second person. It has to be decided before the review goes on. See it under Changes.',
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
];

const actInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  reviewId: uuidSchema,
  /** The review's version, not the member's. */
  rowVersion: z.coerce.number().int().min(0),
});

const send = (
  act: string,
  { memberId, reviewId, rowVersion, idempotencyKey }: z.output<typeof actInput>,
  body = {},
) =>
  apiPost(
    `/api/v1/members/${memberId}/kyc-reviews/${reviewId}/${act}`,
    { row_version: rowVersion, ...body },
    idempotencyKey,
  );

/** Says what the platform still asks of the member before a review of them can go on. */
function explained(result: ActionResult): ActionResult {
  const known = explainAll(result, EXPLAINED);
  if (known.ok || !known.code) return known;
  const setup = setupProblem(known.code);
  if (setup !== null) {
    return {
      ...known,
      formError: `This review can't go on yet: ${setup}. Ask your administrator to put that right.`,
    };
  }
  // An imported member's numbers: nobody saw their documents before they were a member.
  if (known.code === 'member.identifier_not_verified') {
    const number = known.field ? `The ${identifierInSentence(known.field)}` : 'An identity number';
    return {
      ...known,
      formError: `This review can't go on yet. ${number} is not verified yet. Check it under Identity and contacts first.`,
    };
  }
  const problem = recordedProblem(known.code, known.field);
  return problem === null
    ? known
    : { ...known, formError: `This review can't go on yet. ${problem} Change the record first.` };
}

const act = async (name: string, formData: FormData) =>
  explained(await runServerAction(actInput, formData, (input) => send(name, input)));

/** States that the member's details are still right. */
export async function submitReview(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('submit', formData);
}

/** Takes back a submission, by who submitted it. */
export async function withdrawReview(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('withdraw', formData);
}

/** Completes a review, by a second person. */
export async function approveReview(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('approve', formData);
}

const returnInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Say what has to be corrected, in at least 3 characters.')
    .max(500, 'Keep it to 500 characters.'),
});

/** Sends a review back to be done again, by a second person. */
export async function returnReview(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explained(
    await runServerAction(returnInput, formData, ({ reason, ...input }) =>
      send('return', input, { reason }),
    ),
  );
}
