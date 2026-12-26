import { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { uuidSchema } from '@/lib/api/wire';

const RELOAD = 'Reload the page and try again.';

/** The form's values, sent as one JSON field, checked by the schema the form itself uses. An issue
 * keeps the form's own path (`postal.line1`), so it returns to its field. */
export function formValues<S extends z.ZodType>(schema: S) {
  return (input: { values: string }, context: z.RefinementCtx): z.output<S> => {
    let sent: unknown;
    try {
      sent = JSON.parse(input.values);
    } catch {
      context.addIssue({ code: 'custom', path: ['values'], message: RELOAD });
      return z.NEVER;
    }
    const parsed = schema.safeParse(sent);
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
    return z.NEVER;
  };
}

export function startInput<S extends z.ZodType>(schema: S) {
  return z.object({ idempotencyKey: z.uuid(), values: z.string() }).transform((input, context) => ({
    idempotencyKey: input.idempotencyKey,
    values: formValues(schema)(input, context),
  }));
}

/** Whether the member is admitted already: what is saved then waits for a second person. */
const proposes = z
  .literal('1')
  .optional()
  .transform((sent) => sent === '1');

/** One section of a draft: `rowVersion` is the one its page was opened on. */
export function draftInput<S extends z.ZodType>(schema: S) {
  return z
    .object({
      idempotencyKey: z.uuid(),
      memberId: uuidSchema,
      rowVersion: z.coerce.number().int().min(0),
      proposes,
      values: z.string(),
    })
    .transform((input, context) => ({
      idempotencyKey: input.idempotencyKey,
      memberId: input.memberId,
      rowVersion: input.rowVersion,
      proposes: input.proposes,
      values: formValues(schema)(input, context),
    }));
}

/** The people of a draft without one of them. */
export const removePartyInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  proposes,
  partyId: uuidSchema,
});

/** The employments of a draft without one of them. */
export const removeEmploymentInput = removePartyInput
  .omit({ partyId: true })
  .extend({ employmentId: uuidSchema });

/** The signatories of a draft without one of them. */
export const removeSignatoryInput = removePartyInput
  .omit({ partyId: true })
  .extend({ signatoryId: uuidSchema });

/** One document of a draft, for its removal. */
export const removeDocumentInput = removePartyInput
  .omit({ partyId: true })
  .extend({ documentId: uuidSchema });

/** A refusal's code, the message for it, and what to say at a field. */
export type Explained = readonly [string, string, Partial<Record<string, string>>?];

/** The place in the request's `set` that a refusal names (`identifiers[1]`), or `null`. */
export function refusedEntry(result: ActionResult, set: string): number | null {
  if (result.ok) return null;
  // A change holds the signatories inside a section of the same name.
  const field = result.field?.replace(/^signatories\./, '');
  if (!field?.startsWith(`${set}[`)) return null;
  const place = /^\[(\d{1,2})\]$/.exec(field.slice(set.length));
  return place ? Number(place[1]) : null;
}

/** The pack that lists the languages can't be read: English alone needs none. */
const PACK_UNREADABLE = [
  'regulatory.binding_missing',
  'regulatory.pack_version_missing',
  'regulatory.parameter_missing',
  'regulatory.pack_version_content_mismatch',
];

const EXPLAINED: readonly Explained[] = [
  ['member.stale', 'This application changed after you opened this page. Nothing was saved.'],
  ['member.not_author', 'Only the person who started this application can change it.'],
  ['member.not_draft', "This application is no longer a draft, so it can't be changed here."],
  ['member.erased', "This person's details were erased, so the application can't be changed."],
  [
    'member.home_branch_not_active',
    'The application needs an active home branch.',
    { homeBranchId: "This branch isn't active. Choose another." },
  ],
  [
    'member.language_not_supported',
    "The preferred language wasn't accepted.",
    { preferredLanguage: "The institution doesn't use this language. Choose another." },
  ],
  [
    'member.business_date_missing',
    'The institution has no business date yet, so only English can be saved. Choose English, or ask your administrator to open the business date.',
  ],
  ...PACK_UNREADABLE.map((code): Explained => [
    code,
    "The institution's list of languages can't be read, so only English can be saved.",
    { preferredLanguage: 'Choose English, or ask your administrator.' },
  ]),
  ['idempotency_key_reused', 'Your first try was saved, without what you changed since.'],
  [
    'data_keys.unavailable',
    "Protected details can't be saved right now. Try again in a moment, and tell your administrator if it keeps happening.",
  ],
];

export const explainAll = (result: ActionResult, explained: readonly Explained[]): ActionResult =>
  explained.reduce(
    (current, [code, message, fields]) => explain(current, code, message, fields),
    result,
  );

/** The register's refusals of a draft in plain words, never the platform's own text. */
export const explainDraft = (result: ActionResult): ActionResult => explainAll(result, EXPLAINED);

const PROPOSAL_EXPLAINED: readonly Explained[] = [
  ['member.stale', 'This record changed after you opened this page. Nothing was proposed.'],
  [
    'member.kept_entry_unknown',
    'This record changed after you opened this page. Nothing was proposed.',
  ],
  ['member.change_empty', 'Nothing here differs from the record, so there is nothing to propose.'],
  [
    'member.change_pending',
    'Another change to this member is waiting for a second person. Nothing was proposed. See it under Changes.',
  ],
  ['member.change_not_allowed', 'This member can no longer be changed: they have left.'],
  ['member.change_too_large', 'This is too much for one change. Propose it in parts.'],
  ['member.erased', "This person's details were erased, so the record can't be changed."],
  [
    'member.home_branch_not_active',
    'The member needs an active home branch. Nothing was proposed.',
    { homeBranchId: "This branch isn't active. Choose another." },
  ],
  [
    'idempotency_key_reused',
    'Your first try was proposed, without what you changed since. See it under Changes.',
  ],
];

/** The same refusals in the words of a proposed change, when that is what the form sent. */
export const explainProposal = (formData: FormData, result: ActionResult): ActionResult =>
  formData.has('proposes') ? explainAll(result, PROPOSAL_EXPLAINED) : result;

const START_EXPLAINED: readonly Explained[] = [
  // The by-laws are read on it too, for everyone but an individual.
  [
    'member.business_date_missing',
    'The institution has no business date yet, so only an individual who is written to in English can apply. Ask your administrator to open the business date.',
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Look for it under Applications before you start another.',
  ],
  // The by-laws in force can leave out any type, individuals too.
  [
    'member.member_type_not_allowed',
    "The institution's by-laws don't admit this type of member. Nothing was started.",
    { memberType: "The by-laws don't admit this type." },
  ],
  [
    'member.bylaw_parameter_missing',
    "The by-laws in force don't say who can be a member, so the application can't be started. Ask your administrator.",
  ],
  [
    'member.bylaw_version_missing',
    'No by-laws are in force yet, so only an individual can apply. Ask your administrator to record the by-laws.',
    { memberType: 'Only an individual can apply now.' },
  ],
];

/** The same for the page that starts one, which has no application to open again. */
export const explainStart = (result: ActionResult): ActionResult =>
  explainAll(explainDraft(result), START_EXPLAINED);

const ELSEWHERE = 'Change it under Name and membership, then save this again.';
const LANGUAGE_ELSEWHERE = `The application's preferred language can't be used now. ${ELSEWHERE}`;
const ELSEWHERE_EXPLAINED: readonly Explained[] = [
  [
    'member.home_branch_not_active',
    `The application's home branch isn't active any more. ${ELSEWHERE}`,
  ],
  ...['member.language_not_supported', 'member.business_date_missing', ...PACK_UNREADABLE].map(
    (code): Explained => [code, LANGUAGE_ELSEWHERE],
  ),
];

/** The same for the personal details and the addresses, saved together with a branch and a language
 * their pages have no field for. */
export function explainWithoutMembership(result: ActionResult): ActionResult {
  const elsewhere = explainAll(result, ELSEWHERE_EXPLAINED);
  return elsewhere === result ? explainDraft(result) : elsewhere;
}
