import { z } from 'zod';
import { compareAmounts, sumAmounts } from '@/lib/accounting/money';
import { isoToBusinessDate } from '@/lib/business-date';
import { contactProblem, withPhoneAsE164 } from '@/lib/phone';
import type { RelatedParty } from '../record/member-record-contract';
import { nomineeShareTotal } from '../record/member-record-rules';
import { birthDateProblem, isoOf, present, requiredText, text } from './application-schemas';
import {
  isDocumentNumber,
  isMasked,
  isRegistrationNumber,
  MASKED,
  NOT_A_NUMBER,
} from './identity-schema';

export const PARTY_KINDS = ['NEXT_OF_KIN', 'NOMINEE', 'BENEFICIARY'] as const;
export type PartyKind = (typeof PARTY_KINDS)[number];

/** Each kind's words, and its part of an address: `edit/related-parties/<path>/new`. */
export const KIND_WORDS: Record<PartyKind, { path: string; title: string; one: string }> = {
  NEXT_OF_KIN: { path: 'next-of-kin', title: 'Next of kin', one: 'next of kin' },
  NOMINEE: { path: 'nominee', title: 'Nominees', one: 'nominee' },
  BENEFICIARY: { path: 'beneficiary', title: 'Beneficiaries', one: 'beneficiary' },
};
export const kindAt = (path: string): PartyKind | undefined =>
  PARTY_KINDS.find((kind) => KIND_WORDS[kind].path === path);

export const isKnownKind = (kind: string): kind is PartyKind =>
  PARTY_KINDS.some((known) => known === kind);

/** The most people one application holds, of all kinds together (`ReplaceMemberRelatedPartiesRequest`). */
export const MAX_PARTIES = 20;
const WHOLE = '100';
const SHARE = 'Enter a share from 0.01 to 100, with at most two decimals.';

const partyFields = z.object({
  kind: z.enum(PARTY_KINDS),
  fullName: requiredText(200, 'Enter the full name.'),
  relationship: requiredText(60, 'Enter how they are related.'),
  contact: text(200),
  share: z.string().trim(),
  dateOfBirth: z.string(),
  guardianName: text(200),
  guardianContact: text(200),
  identificationType: z.string(),
  identificationNumber: text(40),
});
export type PartyFormValues = z.infer<typeof partyFields>;
export interface RelatedPartiesFormValues {
  parties: PartyFormValues[];
}

/** What the record hides of a person once the member is admitted. */
const HIDDEN_FIELDS = ['contact', 'guardianContact', 'identificationNumber'] as const;
export type HiddenField = (typeof HIDDEN_FIELDS)[number];

/** Somebody on record, with what is hidden of them as a mask: left blank, it stays as it is. */
export interface HeldParty {
  masks: Partial<Record<HiddenField, string>>;
  /** The number stays only with the type it is of. */
  identificationType: string;
}
export const heldParty = (party: RelatedParty): HeldParty => ({
  masks: Object.fromEntries(
    HIDDEN_FIELDS.flatMap((field) => (party[field] === null ? [] : [[field, party[field]]])),
  ),
  identificationType: party.identificationType ?? '',
});

/** A form never starts with a mask: what is hidden is blank. */
export const withoutHidden = (party: PartyFormValues): PartyFormValues => ({
  ...party,
  contact: '',
  guardianContact: '',
  identificationNumber: '',
});

/** Whether a blank field stays as it is on record. The Server Action has only the form to go by, so
 * it takes any blank one and leaves the rest to the platform. */
function stays(party: PartyFormValues, field: string, held: HeldParty | 'unread'): boolean {
  const hidden = HIDDEN_FIELDS.find((each) => each === field);
  if (hidden === undefined || party[hidden] !== '') return false;
  if (held === 'unread') return true;
  return (
    held.masks[hidden] !== undefined &&
    (hidden !== 'identificationNumber' || party.identificationType === held.identificationType)
  );
}

/** A nominee has nine fields, more than one form holds: who they are, then what they receive. A
 * stored one is edited a part at a time. */
export const NOMINEE_PARTS = {
  person: [
    'fullName',
    'relationship',
    'dateOfBirth',
    'identificationType',
    'identificationNumber',
    'guardianName',
    'guardianContact',
  ],
  share: ['share', 'contact'],
} as const satisfies Record<string, readonly (keyof PartyFormValues)[]>;
export type NomineePart = keyof typeof NOMINEE_PARTS;

/** A share of 100.00 as the platform reads one: decimal text, never a float. */
function isShare(share: string): boolean {
  return (
    /^\d{1,3}(\.\d{1,2})?$/.test(share) &&
    compareAmounts(share, '0') > 0 &&
    compareAmounts(share, WHOLE) <= 0
  );
}

/** Whether somebody born on `born` is under eighteen on `day`, both `yyyy-mm-dd`. A leap day's
 * birthday is the last of February in other years, as `LocalDate.plusYears` has it. */
export function isMinorOn(born: string, day: string): boolean {
  const [year = '', month = '', date = ''] = born.split('-');
  if (isoToBusinessDate(born) === null) return false;
  const turning = Number(year) + 18;
  const leap = (turning % 4 === 0 && turning % 100 !== 0) || turning % 400 === 0;
  const birthday = month === '02' && date === '29' && !leap ? '28' : date;
  return `${String(turning).padStart(4, '0')}-${month}-${birthday}` > day;
}

/** The problems of one person, by field. `today` is `null` where only the platform can tell. */
function partyProblems(
  party: PartyFormValues,
  today: string | null,
  country: string | undefined,
): Partial<Record<keyof PartyFormValues, string>> {
  const nominee = party.kind === 'NOMINEE';
  const minor = nominee && today !== null && isMinorOn(party.dateOfBirth, today);
  const guarded = party.guardianName !== '' || party.guardianContact !== '';
  const number = party.identificationNumber;
  const numberProblem = () => {
    if (party.identificationType === '') return undefined;
    if (number === '') return 'Enter the number.';
    if (party.identificationType === 'BIRTH_CERTIFICATE') {
      return isRegistrationNumber(number)
        ? undefined
        : 'Use 4 to 30 letters, digits, /, - or a dot.';
    }
    return isDocumentNumber(number) ? undefined : NOT_A_NUMBER;
  };
  const freeText = (contact: string) =>
    isMasked(contact) ? MASKED : (contactProblem(contact, country) ?? undefined);
  return {
    contact: nominee && party.contact === '' ? 'Enter a contact.' : freeText(party.contact),
    share: nominee && !isShare(party.share) ? SHARE : undefined,
    dateOfBirth:
      party.dateOfBirth === ''
        ? nominee
          ? 'Enter the date of birth.'
          : undefined
        : (birthDateProblem(party.dateOfBirth) ?? undefined),
    guardianName:
      (minor || guarded) && party.guardianName === ''
        ? minor
          ? "Enter the guardian's name. This nominee is under 18."
          : "Enter the guardian's name."
        : undefined,
    guardianContact:
      (minor || guarded) && party.guardianContact === ''
        ? "Enter the guardian's contact."
        : freeText(party.guardianContact),
    identificationNumber: numberProblem(),
  };
}

/** The nominees' shares that can be read, added up as `60.00`. */
export function shareTotal(parties: readonly Pick<PartyFormValues, 'kind' | 'share'>[]): string {
  const shares = parties.flatMap(({ kind, share }) =>
    kind === 'NOMINEE' && isShare(share.trim()) ? [share.trim()] : [],
  );
  return sumAmounts(['0.00', ...shares]);
}

/**
 * The form's rules, which are the platform's (`relatedPartyViolation`). `today` is the business date
 * the page was opened on, which decides who is under eighteen; the Server Action passes `null` and
 * leaves that to the platform. `own` is the one person a form shows: the others are sent as stored,
 * so a problem of theirs is never one the reader of that form could mend. The same goes for the
 * other `part` of a stored nominee. `country` is the one a contact's local phone number is read in:
 * the form writes it as E.164, which the action then expects. A `whole` set has every nominee's share
 * on the page, and they come to 100.00 as a member's have to. `held` is the person as an admitted
 * member's record has them.
 */
export function relatedPartiesFormSchema(
  today: string | null,
  own?: number,
  country?: string,
  part?: NomineePart,
  whole = false,
  held?: HeldParty | 'unread',
) {
  const shown = (index: number) => own === undefined || index === own;
  const shows = (party: PartyFormValues, field: string) =>
    part === undefined ||
    party.kind !== 'NOMINEE' ||
    NOMINEE_PARTS[part].some((known) => known === field);
  const written = (party: PartyFormValues, field: 'contact' | 'guardianContact') =>
    shows(party, field) ? withPhoneAsE164(party[field], country) : party[field];
  return z
    .object({
      parties: z
        .array(partyFields)
        .max(MAX_PARTIES, `At most ${String(MAX_PARTIES)} people can be recorded.`),
    })
    .superRefine(({ parties }, context) => {
      parties.forEach((party, index) => {
        if (!shown(index)) return;
        for (const [field, message] of Object.entries(partyProblems(party, today, country))) {
          if (message && shows(party, field) && !(held && stays(party, field, held)))
            context.addIssue({ code: 'custom', path: ['parties', index, field], message });
        }
      });
      const last = parties.findLastIndex(({ kind }) => kind === 'NOMINEE');
      const total = shareTotal(parties);
      if (whole) {
        const unread = parties.flatMap(({ kind, share }, index) =>
          kind === 'NOMINEE' && !isShare(share) ? [index] : [],
        );
        for (const index of unread.filter((at) => !shown(at))) {
          context.addIssue({ code: 'custom', path: ['parties', index, 'share'], message: SHARE });
        }
        if (last === -1 || unread.length > 0 || compareAmounts(total, WHOLE) === 0) return;
        context.addIssue({
          code: 'custom',
          path: ['parties', last, 'share'],
          message: `The shares come to ${total}%. Together they have to be 100.00%.`,
        });
        return;
      }
      if (compareAmounts(total, WHOLE) <= 0) return;
      context.addIssue({
        code: 'custom',
        path: ['parties', own ?? last, 'share'],
        message: `The shares come to ${total}%. Together they can be at most 100.00%.`,
      });
    })
    .transform(({ parties }) => ({
      parties: parties.map((party, index) =>
        shown(index)
          ? {
              ...party,
              contact: written(party, 'contact'),
              guardianContact: written(party, 'guardianContact'),
            }
          : party,
      ),
    }));
}

export const blankParty = (kind: PartyKind): PartyFormValues => ({
  kind,
  fullName: '',
  relationship: '',
  contact: '',
  share: '',
  dateOfBirth: '',
  guardianName: '',
  guardianContact: '',
  identificationType: '',
  identificationNumber: '',
});

export function relatedPartiesDefaults(parties: readonly RelatedParty[]): RelatedPartiesFormValues {
  return {
    parties: parties.flatMap((party) =>
      isKnownKind(party.kind)
        ? [
            {
              kind: party.kind,
              fullName: party.fullName,
              relationship: party.relationship,
              contact: party.contact ?? '',
              share: party.allocationPercent ?? '',
              dateOfBirth: isoOf(party.dateOfBirth),
              guardianName: party.guardianName ?? '',
              guardianContact: party.guardianContact ?? '',
              identificationType: party.identificationType ?? '',
              identificationNumber: party.identificationNumber ?? '',
            },
          ]
        : [],
    ),
  };
}

/** One person as the platform takes them: what is blank is left out. */
export const partyWire = (party: PartyFormValues): Record<string, string> =>
  present({
    relation_kind: party.kind,
    full_name: party.fullName,
    relationship: party.relationship,
    contact: party.contact,
    allocation_percent: party.kind === 'NOMINEE' ? party.share : null,
    date_of_birth: isoToBusinessDate(party.dateOfBirth),
    guardian_name: party.guardianName,
    guardian_contact: party.guardianContact,
    identification_type: party.identificationType,
    identification_number: party.identificationType === '' ? null : party.identificationNumber,
  });

/** Everybody the member is to have (`PUT` replaces them all): the form's own, then any stored person
 * of a kind it has no section for. */
export function relatedPartiesWire(
  { parties }: RelatedPartiesFormValues,
  stored: readonly RelatedParty[],
): Record<string, string>[] {
  return [
    ...parties.map(partyWire),
    ...stored
      .filter(({ kind }) => !isKnownKind(kind))
      .map((party) =>
        present({
          relation_kind: party.kind,
          full_name: party.fullName,
          relationship: party.relationship,
          contact: party.contact,
          allocation_percent: party.allocationPercent,
          date_of_birth: party.dateOfBirth,
          guardian_name: party.guardianName,
          guardian_contact: party.guardianContact,
          identification_type: party.identificationType,
          identification_number: party.identificationNumber,
        }),
      ),
  ];
}

/** Why nobody of this kind can be added, or `null` when somebody can. */
export function noRoomFor(
  kind: PartyKind,
  parties: readonly RelatedParty[],
  /** Whether the other nominees' shares can change with it, as they do in a change to a member. */
  sharesToo = false,
): string | null {
  if (parties.length >= MAX_PARTIES) {
    return `At most ${String(MAX_PARTIES)} people can be recorded in all. Remove somebody to add another.`;
  }
  const nominees = parties.filter((party) => party.kind === 'NOMINEE');
  return kind === 'NOMINEE' && !sharesToo && compareAmounts(nomineeShareTotal(nominees), WHOLE) >= 0
    ? "The nominees' shares already come to 100.00%. Lower a share to add another nominee."
    : null;
}

type PartiesState = 'added' | 'to-finish' | 'not-started' | 'unknown';

/** How far one kind is, by the platform's own rule at submission (`submissionViolation`): nominees,
 * when there are any, share exactly 100.00. */
export function kindState(kind: PartyKind, parties: readonly RelatedParty[] | null): PartiesState {
  if (parties === null) return 'unknown';
  const own = parties.filter((party) => party.kind === kind);
  if (own.length === 0) return 'not-started';
  return kind === 'NOMINEE' && compareAmounts(nomineeShareTotal(own), WHOLE) !== 0
    ? 'to-finish'
    : 'added';
}
