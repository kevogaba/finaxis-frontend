'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from './draft-input';
import { identifierInSentence, recordedProblem, setupProblem } from './readiness-rules';

const RELOAD = 'Close this and reload the page.';
const movedOn = (code: string, what: string): Explained => [
  code,
  `This application has moved on, so it ${what}. ${RELOAD}`,
];

const EXPLAINED: readonly Explained[] = [
  [
    'member.stale',
    `This application changed after you opened this page. Nothing was done. ${RELOAD}`,
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
  ['member.not_author', 'Only the person who started this application can submit it.'],
  ['member.not_draft', `This application was already submitted or closed. ${RELOAD}`],
  [
    'member.verifier_is_maker',
    'You started or submitted this application, so somebody else has to check it.',
  ],
  [
    'member.checker_is_maker',
    'You started or submitted this application, so somebody else has to decide on it.',
  ],
  movedOn('member.not_submitted', 'is no longer waiting for its identity checks'),
  movedOn('member.not_returnable', 'can no longer be sent back'),
  movedOn('member.not_under_review', 'is no longer waiting for a decision'),
  movedOn('member.not_approved', 'is no longer waiting to be admitted'),
  movedOn('member.not_withdrawable', 'can no longer be withdrawn'),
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

/** One step of an application (`POST /members/{id}/{act}`), with its known refusals explained. */
async function take(act: string, formData: FormData): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, ({ memberId, rowVersion, idempotencyKey }) =>
      apiPost(`/api/v1/members/${memberId}/${act}`, { row_version: rowVersion }, idempotencyKey),
    ),
    EXPLAINED,
  );
}

async function takeWithReason(act: string, formData: FormData): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      reasonInput,
      formData,
      ({ memberId, rowVersion, reason, idempotencyKey }) =>
        apiPost(
          `/api/v1/members/${memberId}/${act}`,
          { row_version: rowVersion, reason },
          idempotencyKey,
        ),
    ),
    EXPLAINED,
  );
}

/** The message `explained` gives a refusal, or the one it already has. */
function refusing(
  result: ActionResult,
  explained: (code: string, field?: string) => string | null,
): ActionResult {
  if (result.ok || !result.code) return result;
  return { ...result, formError: explained(result.code, result.field) ?? result.formError };
}

const numberOf = (field: string | undefined) =>
  field === undefined ? null : identifierInSentence(field);

/** Sends a draft for checking, by its author. The platform refuses with the first thing it lacks. */
export async function submitApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return refusing(await take('submit', formData), (code, field) => {
    if (code === 'member.identifier_duplicate') {
      const number = numberOf(field);
      return `Another member already has ${number === null ? 'one of these numbers' : `this ${number}`}. Nothing was submitted. Check the number, or search for them under Find a member.`;
    }
    const setup = setupProblem(code);
    if (setup !== null) {
      return `This application can't be submitted yet: ${setup}. Ask your administrator to put that right.`;
    }
    const lacks = recordedProblem(code, field);
    return lacks === null ? null : `Nothing was submitted. ${lacks}`;
  });
}

/** Says that every identity number was verified: the application then waits for a decision. */
export async function completeChecks(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return refusing(await take('complete-verification', formData), (code, field) => {
    if (code !== 'member.identifier_not_verified') return null;
    const number = numberOf(field);
    return `${number === null ? 'An identity number' : `The ${number}`} is not verified yet. Check it under Identity and contacts first.`;
  });
}

/** Sends an application back to who started it, who can then correct and submit it again. */
export async function returnApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return await takeWithReason('return', formData);
}

/** Refuses an application for good. */
export async function rejectApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return await takeWithReason('reject', formData);
}

/** Accepts an application. The platform looks again at what can have changed since submission. */
export async function approveApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return refusing(await take('approve', formData), (code, field) => {
    const problem =
      code === 'member.identifier_not_verified'
        ? `The ${numberOf(field) ?? 'identity number'} is not verified.`
        : recordedProblem(code, field);
    return problem === null
      ? null
      : `Nothing was approved. ${problem} Send the application back to be corrected.`;
  });
}

const FEE_PROBLEMS: Readonly<Record<string, string>> = {
  'member.admission_branch_not_selected':
    "there is an entrance fee to post. First choose the application's branch at the top of the page",
  'member.payment_reference_missing':
    'the proof of payment has no payment reference. Withdraw this application and start it again with one',
  'member.admission_fee_currency':
    "the entrance fee is not in the institution's own currency. Ask your administrator to correct the by-laws",
  'member.admission_fee_not_held':
    "the entrance fee hasn't been received. Record it under Payments first",
  'member.admission_fee_not_cleared':
    "the entrance fee's posting rule doesn't take the money from the account for money received. Ask whoever keeps the accounts to change it",
  'accounting.posting_retries_exhausted':
    'the accounts were busy, and nothing was posted. Try again',
};

/** Makes an approved applicant a member: they get their number, and any entrance fee is posted. */
export async function admitApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return refusing(await take('admit', formData), (code, field) => {
    const why = FEE_PROBLEMS[code] ?? setupProblem(code);
    if (why) return `Nobody was admitted: ${why}.`;
    if (code.startsWith('accounting.')) {
      return "Nobody was admitted: the entrance fee can't be posted to the accounts. Ask whoever keeps the accounts to check the entrance fee's posting rule and the open period, then try again.";
    }
    const problem = recordedProblem(code, field);
    return problem === null ? null : `Nobody was admitted. ${problem}`;
  });
}

/** Gives up a draft or an approved application. It can't be opened again. */
export async function withdrawApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return await takeWithReason('withdraw', formData);
}
