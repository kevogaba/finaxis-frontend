import type { ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { PHONE_INVALID } from '@/lib/phone';
import { explainAll, explainDraft, refusedEntry, type Explained } from './draft-input';

const NOT_ACCEPTED = 'Check this number and enter it again.';
const IDENTIFIER_IN_A_SENTENCE: Partial<Record<string, string>> = {
  REGISTRATION_NUMBER: 'registration number',
  NATIONAL_ID: 'national ID',
  PASSPORT: 'passport number',
  TAX_ID: 'tax number',
  PHONE: 'phone number',
  EMAIL: 'email address',
};

/** A number or contact that wasn't accepted: by its name when the refusal says which, and at its
 * `field` on the page. */
export const explainIdentifier = (
  result: ActionResult,
  type: string | undefined,
  field?: string | null,
): ActionResult =>
  explain(
    explainDraft(result),
    'member.identifier_invalid',
    type === undefined
      ? "One of these wasn't accepted. Nothing was saved. Check them and try again."
      : `The ${IDENTIFIER_IN_A_SENTENCE[type] ?? 'number'} wasn't accepted. Nothing was saved.`,
    field ? { [field]: type === 'PHONE' ? PHONE_INVALID : NOT_ACCEPTED } : {},
  );

export const explainRelatedParties = (result: ActionResult): ActionResult =>
  explain(
    explain(
      explainDraft(result),
      'member.guardian_required',
      "A nominee is under 18, so a guardian is needed. Nothing was saved. Add the guardian's name and contact.",
    ),
    'member.business_date_missing',
    "The institution has no business date yet, so a nominee's age can't be checked. Nothing was saved. Ask your administrator to open the business date.",
  );

/** Only the platform knows the business date a nominee's age is measured at when a save arrives. */
const PARTY_REFUSED: Partial<Record<string, readonly [field: string, message: string]>> = {
  'member.guardian_required': ['guardianName', "Enter the guardian's name."],
  'member.identification_invalid': [
    'identificationNumber',
    'Check this number and enter it again.',
  ],
  'member.related_party_contact_invalid': ['contact', 'Check this contact and enter it again.'],
  'member.allocation_invalid': [
    'share',
    'Use a share from 0.01 to 100, with at most two decimals.',
  ],
};

/** A refusal about one person: at their field when the page shows them, by their name when it is
 * somebody recorded earlier, whom the page can't correct. `undo` is what to do after that. */
export function explainParty(
  result: ActionResult,
  names: readonly string[],
  own: number | undefined,
  undo: string,
  /** The person's place on the page, where the platform was told of them in another order. */
  shownAt = own,
): ActionResult {
  const place = refusedEntry(result, 'related_parties');
  const name = names[place ?? -1];
  if (result.ok || place === null || name === undefined) return result;
  const minor = result.code === 'member.guardian_required';
  if (place !== own) {
    return {
      ...result,
      formError: minor
        ? `${name} is under 18 now, so they need a guardian first. Nothing was saved. Go back to the list, add their guardian, then ${undo} again.`
        : `${name}'s details have to be corrected first. Nothing was saved. Go back to the list, open them, then ${undo} again.`,
    };
  }
  const refused = PARTY_REFUSED[result.code ?? ''];
  return {
    ...result,
    ...(minor && {
      formError:
        "This nominee is under 18, so a guardian is needed. Nothing was saved. Add the guardian's name and contact.",
    }),
    fieldErrors: refused
      ? { ...result.fieldErrors, [`parties.${String(shownAt)}.${refused[0]}`]: refused[1] }
      : result.fieldErrors,
  };
}

const PAYROLL_TAKEN = 'Another member or application has this payroll number with the employer.';

/** A refusal names the employment, and it is always the page's own: the others are as stored. */
const EMPLOYMENT_EXPLAINED: readonly Explained[] = [
  [
    'member.employment_periods_overlap',
    "Two employments with one employer can't share a day. Nothing was saved.",
    { fromDate: 'Another employment with this employer includes some of these days.' },
  ],
  [
    'member.payroll_number_duplicate',
    `${PAYROLL_TAKEN} Nothing was saved.`,
    { payrollNumber: PAYROLL_TAKEN },
  ],
  [
    'member.employment_not_allowed',
    "Only an individual member has employments, so this can't be saved.",
  ],
];

export const explainEmployment = (result: ActionResult): ActionResult =>
  explainAll(explainDraft(result), EMPLOYMENT_EXPLAINED);

/** The employer closed since the page was opened. `choosing`: whether the page lets them choose. */
export function explainEmployer(result: ActionResult, choosing: boolean): ActionResult {
  return choosing
    ? explain(
        result,
        'member.employment_employer_unavailable',
        "This employer isn't active any more. Nothing was saved.",
        { employerId: 'Choose another employer.' },
      )
    : explain(
        result,
        'member.employment_employer_unavailable',
        "This employer isn't active any more, so the first day can't change and the last day can only move earlier. Nothing was saved.",
      );
}
