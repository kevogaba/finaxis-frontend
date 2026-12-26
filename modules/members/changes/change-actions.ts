'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { isPhoneNumber, PHONE_INVALID } from '@/lib/phone';
import { explainAll, type Explained } from '../applications/draft-input';
import { recordedProblem, setupProblem } from '../applications/readiness-rules';
import { RETYPED_NUMBERS } from './change-rules';

const RELOAD = 'Close this and reload the page.';
const EXPLAINED: readonly Explained[] = [
  ['member.change_not_pending', `This change was already decided or withdrawn. ${RELOAD}`],
  ['member.change_not_proposer', 'Only the person who proposed this change can take it back.'],
  [
    'member.change_checker_is_proposer',
    'You proposed this change, so somebody else has to decide on it.',
  ],
  [
    'member.change_stale',
    `The change or the member changed after this was proposed or opened. Nothing was done. ${RELOAD} If it is refused again, reject it and have it proposed again.`,
  ],
  [
    'member.change_not_allowed',
    'This member can no longer be changed: they have left. Reject the change instead.',
  ],
  ['member.change_empty', 'This change has nothing in it: no file was added. Reject it instead.'],
  [
    'member.verifier_is_maker',
    'Approving this change also verifies the new number, and you uploaded or approved the import that brought this member in. So somebody else has to approve it.',
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
  [
    'member.identifier_duplicate',
    'Nothing was approved. Another member already has one of these numbers. Search for them under Find a member.',
  ],
  [
    'member.payroll_number_duplicate',
    'Nothing was approved. Another member already has this payroll number with this employer.',
  ],
  [
    'data_keys.unavailable',
    "Protected details can't be saved right now. Try again in a moment, and tell your administrator if it keeps happening.",
  ],
];

const actInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  changeId: uuidSchema,
  /** The change's version, not the member's. */
  rowVersion: z.coerce.number().int().min(0),
});
type Act = z.output<typeof actInput>;

const send = (act: string, { memberId, changeId, rowVersion, idempotencyKey }: Act, body = {}) =>
  apiPost(
    `/api/v1/members/${memberId}/changes/${changeId}/${act}`,
    { row_version: rowVersion, ...body },
    idempotencyKey,
  );

/** Takes back a change, by who proposed it. */
export async function withdrawChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) => send('withdraw', input)),
    EXPLAINED,
  );
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** Refuses a change, by a second person. The member stays as they are. */
export async function rejectChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, ({ reason, ...input }) =>
      send('reject', input, { reason }),
    ),
    EXPLAINED,
  );
}

const typed = z.string().trim().max(254).optional();
const approveInput = actInput
  .extend({
    /** The numbers the page asked for, by their types. */
    types: z
      .string()
      .transform((types) => RETYPED_NUMBERS.filter((type) => types.split(',').includes(type))),
    NATIONAL_ID: typed,
    PASSPORT: typed,
    TAX_ID: typed,
    REGISTRATION_NUMBER: typed,
    PHONE: typed,
  })
  .superRefine((input, context) => {
    for (const type of input.types) {
      const value = input[type];
      const message = !value
        ? 'Type the number.'
        : type === 'PHONE' && !isPhoneNumber(value)
          ? PHONE_INVALID
          : null;
      if (message) context.addIssue({ code: 'custom', path: [type], message });
    }
  });

/** Applies a change to the member, by a second person who types its new numbers again. */
export async function approveChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let asked: readonly string[] = [];
  const result = explainAll(
    await runServerAction(approveInput, formData, (input) => {
      asked = input.types;
      return send('approve', input, {
        confirmations: input.types.map((type) => ({ identifier_type: type, value: input[type] })),
      });
    }),
    EXPLAINED,
  );
  if (result.ok || !result.code) return result;
  // The platform doesn't say which number is wrong.
  if (result.code === 'member.confirmation_mismatch') {
    const [only, ...more] = asked;
    return only !== undefined && more.length === 0
      ? {
          ...result,
          formError: 'Nothing was approved. Read the number again and type it.',
          fieldErrors: { [only]: 'This is not the number in the change.' },
        }
      : {
          ...result,
          formError:
            'Nothing was approved. One of these is not the number in the change. Read each again and type it.',
        };
  }
  const setup = setupProblem(result.code);
  if (setup !== null) {
    return {
      ...result,
      formError: `This change can't be approved yet: ${setup}. Ask your administrator to put that right.`,
    };
  }
  const problem = recordedProblem(result.code, result.field);
  return problem === null
    ? result
    : {
        ...result,
        formError: `Nothing was approved. ${problem} ${
          result.code === 'member.document_required'
            ? 'Who proposed the change can add it.'
            : 'Reject the change, and say why.'
        }`,
      };
}
