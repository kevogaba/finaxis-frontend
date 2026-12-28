import { humanizeEnum } from '@/components/data-display/status-chip';
import { documentLabel } from '../record/documents-rules';
import { identifierTypeLabel } from '../record/member-record-rules';
import type { DraftSection } from './application-rules';
import type { Readiness, Requirement, UpkeepReadiness } from './readiness-contract';

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const or = new Intl.ListFormat('en-GB', { type: 'disjunction' });

const IDENTIFIERS: Readonly<Record<string, string>> = {
  NATIONAL_ID: 'a national ID',
  PASSPORT: 'a passport',
  TAX_ID: 'a tax number',
  REGISTRATION_NUMBER: 'a registration number',
};
const DOCUMENTS: Readonly<Record<string, string>> = {
  PHOTO: 'a photo',
  SIGNATURE: 'a signature',
  ID_SCAN: 'an identity document',
  REGISTRATION_CERTIFICATE: 'a registration certificate',
  MANDATE: 'a signing mandate',
  ADMISSION_PERMISSION: 'the permission to join',
  SIGNED_FORM: 'a signed form',
};
const oneOf = (words: Readonly<Record<string, string>>, items: string | null): string =>
  or.format(
    (items ?? '').split('|').map((item) => words[item] ?? humanizeEnum(item).toLowerCase()),
  );
/** `National ID` keeps its capitals in the middle of a sentence. */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** What a requirement asks for, completing "Needs …". */
const MISSING: Readonly<Record<string, string | ((item: string | null) => string)>> = {
  'member.mandate_rule_missing': 'who has to sign',
  'member.signatories_insufficient': 'enough signatories for the rule chosen',
  'member.entity_identifiers_missing': (item) => oneOf(IDENTIFIERS, item),
  'member.date_of_birth_required': 'a date of birth',
  'member.gender_required': 'a gender',
  'member.marital_status_required': 'a marital status',
  'member.occupation_required': 'an occupation',
  'member.address_required': 'a physical address',
  'member.identity_identifier_required': (item) => oneOf(IDENTIFIERS, item),
  'member.tax_identifier_required': 'a tax number',
  'member.document_required': (item) => oneOf(DOCUMENTS, item),
  'member.payment_proof_required': 'proof that the entrance fee was paid',
  'member.payment_reference_required': 'the payment reference of the proof of payment',
  'member.next_of_kin_required': 'a next of kin',
  'member.consent_required': 'their consent to use their personal data',
};

/** An identifier's label in the middle of a sentence. */
export const identifierInSentence = (type: string) => inSentence(identifierTypeLabel(type));

/** What is wrong with something recorded, as a sentence. */
const WRONG: Readonly<Record<string, string | ((item: string | null) => string)>> = {
  'member.home_branch_not_active': 'The home branch is closed or suspended. Choose another.',
  'member.member_type_not_allowed': "The by-laws in force don't admit this type of member.",
  'member.signatory_not_active': 'Every signatory has to be an active member.',
  'member.under_age': 'An applicant has to be 18 or older.',
  'member.identifier_expired': (item) => `The ${identifierInSentence(item ?? '')} has expired.`,
  'member.document_expired': (item) => `The ${inSentence(documentLabel(item ?? ''))} has expired.`,
  'member.allocation_incomplete': "The nominees' shares have to come to 100.00%.",
};

const wordsOf = (
  words: typeof MISSING,
  { code, item }: Pick<Requirement, 'code' | 'item'>,
): string[] => {
  const known = words[code];
  if (known === undefined) return [];
  return [typeof known === 'string' ? known : known(item)];
};

/** What a section's requirements ask for, in words, or `undefined` for none. */
export function needsText(
  requirements: readonly Pick<Requirement, 'code' | 'item'>[],
): string | undefined {
  if (requirements.length === 0) return undefined;
  const missing = requirements.flatMap((each) => wordsOf(MISSING, each));
  const sentences = [
    ...(missing.length > 0 ? [`Needs ${and.format(missing)}.`] : []),
    ...requirements.flatMap((each) => wordsOf(WRONG, each)),
  ];
  return sentences.length > 0 ? sentences.join(' ') : 'Something here is still needed.';
}

const SECTION_OF: Record<Exclude<Requirement['section'], 'RELATED_PARTIES'>, DraftSection['id']> = {
  BRANCH: 'name',
  BY_LAWS: 'name',
  SIGNATORIES: 'signatories',
  PERSONAL_DETAILS: 'personal',
  ADDRESS: 'addresses',
  IDENTIFIERS: 'identity',
  DOCUMENTS: 'documents',
  CONSENT: 'consent',
};
const sectionOf = ({ section, code }: Requirement): DraftSection['id'] =>
  section === 'RELATED_PARTIES'
    ? code === 'member.allocation_incomplete'
      ? 'nominees'
      : 'next-of-kin'
    : SECTION_OF[section];

const NOTES: Readonly<Record<string, { section: DraftSection['id']; text: string }>> = {
  NO_PHONE: { section: 'identity', text: 'No phone number, so they get no text messages.' },
  SIGNATORY_NOT_COUNTING: {
    section: 'signatories',
    text: 'A signatory who is suspended, leaving or gone can’t sign now.',
  },
};

const NO_BUSINESS_DATE = 'member.business_date_missing';

/**
 * The sections with what the platform still asks of each, and consent, which only it can tell. A
 * section it asks nothing of is optional while it is empty, except the numbers and documents of an
 * institution whose rules it couldn't read.
 */
export function withReadiness(
  sections: readonly DraftSection[],
  { requirements, warnings, blockedBy }: Readiness,
  /** Where this person records consent, or `null` when they can't. */
  consent: { href: string | null },
): DraftSection[] {
  const nothingChecked = blockedBy.includes(NO_BUSINESS_DATE);
  const asked = (id: DraftSection['id']) => requirements.filter((each) => sectionOf(each) === id);
  const all: DraftSection[] = [
    ...sections,
    {
      id: 'consent',
      label: 'Consent',
      state: nothingChecked ? 'unknown' : asked('consent').length > 0 ? 'not-started' : 'added',
      href: asked('consent').length > 0 ? consent.href : null,
    },
  ];
  return all.map(({ optional, ...section }) => {
    const needs = needsText(asked(section.id));
    const note = warnings.map((code) => NOTES[code]).find((each) => each?.section === section.id);
    const unsure =
      nothingChecked ||
      (blockedBy.length > 0 && (section.id === 'identity' || section.id === 'documents'));
    return {
      ...section,
      ...(needs === undefined
        ? unsure && !(optional && section.id !== 'documents')
          ? {}
          : { optional: true as const }
        : { needs, state: section.state === 'not-started' ? 'not-started' : 'to-finish' }),
      ...(note && { note: note.text }),
    };
  });
}

const REASONS: Readonly<Record<string, string>> = {
  [NO_BUSINESS_DATE]: 'there is no business date',
  'member.bylaw_version_missing': 'no by-laws are in force',
  'member.bylaw_parameter_missing': "the by-laws in force don't say everything",
  'regulatory.binding_missing': 'no regulatory pack is in force',
  'regulatory.parameter_missing':
    "the regulatory pack doesn't say which identity details and documents a member needs",
};

/** Why the list may be short, to follow a colon, or `null` when it is whole. */
export function unknownReasons(blockedBy: readonly string[]): string | null {
  if (blockedBy.length === 0) return null;
  const reasons = blockedBy.map(
    (code) => REASONS[code] ?? "the institution's set-up isn't finished",
  );
  return and.format([...new Set(reasons)]);
}

/** What still stops an act that checks an application again, as a sentence, or `null` where the
 * refusal is not about what is recorded. */
export const recordedProblem = (code: string, field?: string): string | null =>
  code in MISSING || code in WRONG ? (needsText([{ code, item: field ?? null }]) ?? null) : null;

/** Why the platform couldn't check at all, or `null` for another refusal. */
export const setupProblem = (code: string): string | null =>
  code in REASONS || code.startsWith('regulatory.') || code.startsWith('member.bylaw_')
    ? unknownReasons([code])
    : null;

/** What else keeps a change or a review from going on. A drifted change is one to propose again. */
const BLOCKS: Readonly<Record<string, string>> = {
  'member.change_not_allowed': 'The member has left, so they can’t be changed.',
  'member.change_stale': 'The member’s record changed after this was proposed.',
  'member.change_empty': 'It has nothing in it: no file was added.',
  'member.change_pending': 'A change to this member is waiting for a second person.',
  'member.kyc_review_not_allowed': 'Only an active, dormant or suspended member is reviewed.',
  'member.identifier_not_verified':
    'Every number a document proves has to be verified under Identity and contacts.',
};

/** What stands in the way of a change or a review, as sentences, or `null` for nothing. */
export function inTheWay({ requirements, blockedBy }: UpkeepReadiness): string | null {
  const setup = unknownReasons(blockedBy.filter((code) => setupProblem(code) !== null));
  const sentences = [
    needsText(requirements),
    ...blockedBy.map((code) => BLOCKS[code]),
    setup === null ? undefined : `It can’t be checked: ${setup}.`,
  ].filter((sentence) => sentence !== undefined);
  if (sentences.length > 0) return sentences.join(' ');
  return blockedBy.length > 0 ? 'Something else about the member has to be put right.' : null;
}
