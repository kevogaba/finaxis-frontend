import type { z } from 'zod';
import { withPhoneAsE164 } from '@/lib/phone';
import {
  KIND_WORDS,
  isKnownKind,
  type PartyFormValues,
} from '../applications/related-parties-schema';
import type { Employment, MemberIdentifier, RelatedParty } from '../record/member-record-contract';
import { identifierTypeLabel } from '../record/member-record-rules';

/**
 * A change states a set whole, and the platform hides part of what is in it (MG-21). So whoever
 * proposes one types again each hidden value that stays. The mask keeps a value's length and its end,
 * which is enough to stop a slip from becoming a change nobody meant.
 */
export interface KeptValue {
  /** The id of the entry it belongs to. */
  entry: string;
  field: string;
  label: string;
  mask: string;
  /** How the platform writes it: letters and digits alone, a code with its signs, or as typed. */
  as: 'number' | 'code' | 'email' | 'phone' | 'contact';
}

const masks = (mask: string, value: string): boolean => {
  const tail = mask.replace(/^\*+/, '');
  return value.length === mask.length && value.endsWith(tail);
};

const masksEmail = (mask: string, value: string): boolean => {
  const [first = '', domain = ''] = mask.split('***@');
  return value.startsWith(first) && value.endsWith(`@${domain}`) && value.indexOf('@') > 0;
};

/** What was typed as the platform holds it, or `null` when it can't be the value behind the mask. */
export function asKept(
  { mask, as }: Pick<KeptValue, 'mask' | 'as'>,
  typed: string,
  country?: string,
): string | null {
  const text = typed.normalize('NFKC').trim();
  if (as === 'email') {
    const email = text.toLowerCase();
    return masksEmail(mask, email) ? email : null;
  }
  const contact = [withPhoneAsE164(text, country), text];
  const written = {
    number: [text.toUpperCase().replace(/[\s-]/g, '')],
    code: [text.toUpperCase().replace(/\s/g, '')],
    phone: contact,
    contact,
  }[as];
  return written.find((value) => masks(mask, value)) ?? null;
}

/** A form's schema that also asks for each hidden value again, and gives it as the platform holds it. */
export const withKept = <S extends z.ZodType<{ kept?: string[] }>>(
  schema: S,
  list: readonly KeptValue[],
  country?: string,
) =>
  schema.transform((values, context) => ({
    ...values,
    kept: list.map((hidden, index) => {
      const typed = values.kept?.[index] ?? '';
      const value = asKept(hidden, typed, country);
      if (value !== null) return value;
      context.addIssue({
        code: 'custom',
        path: ['kept', index],
        message:
          typed.trim() === '' ? 'Type it again.' : `This is not the one on record, ${hidden.mask}.`,
      });
      return '';
    }),
  }));

const STEP_FIELDS = 8;

/** The hidden values in steps of at most eight, one entry's together. */
export function keptSteps<T extends Pick<KeptValue, 'entry'>>(list: readonly T[]): T[][] {
  const entries = [...new Set(list.map(({ entry }) => entry))].map((id) =>
    list.filter(({ entry }) => entry === id),
  );
  const steps: T[][] = [];
  for (const values of entries) {
    const last = steps.at(-1);
    if (last && last.length + values.length <= STEP_FIELDS) last.push(...values);
    else steps.push([...values]);
  }
  return steps;
}

/** The hidden value of one entry, or `undefined`. */
export const keptOf = (
  list: readonly KeptValue[],
  typed: readonly string[],
  entry: string,
  field: string,
): string | undefined =>
  typed[list.findIndex((value) => value.entry === entry && value.field === field)];

const HOW: Readonly<Record<string, KeptValue['as']>> = {
  REGISTRATION_NUMBER: 'code',
  BIRTH_CERTIFICATE: 'code',
  PHONE: 'phone',
  EMAIL: 'email',
};

/** The numbers and contacts that stay when one of `type` changes. */
export const keptIdentifiers = (
  identifiers: readonly MemberIdentifier[],
  type: string,
): KeptValue[] =>
  identifiers
    .filter((identifier) => identifier.type !== type)
    .map((identifier) => ({
      entry: identifier.id,
      field: 'value',
      label: identifierTypeLabel(identifier.type),
      mask: identifier.value,
      as: HOW[identifier.type] ?? 'number',
    }));

/** The payroll numbers that stay when one employment changes. */
export const keptEmployments = (
  employments: readonly Employment[],
  without?: string,
): KeptValue[] =>
  employments.flatMap(({ id, employerName, payrollNumber }) =>
    id === without || payrollNumber === null
      ? []
      : [
          {
            entry: id,
            field: 'payrollNumber',
            label: `Payroll number at ${employerName}`,
            mask: payrollNumber,
            as: 'code' as const,
          },
        ],
  );

const PARTY_HIDDEN = {
  contact: 'Contact',
  guardianContact: "Guardian's contact",
  identificationNumber: 'Identification number',
} as const satisfies Partial<Record<keyof PartyFormValues, string>>;
export type PartyHidden = keyof typeof PARTY_HIDDEN;
export const PARTY_HIDDEN_FIELDS = Object.keys(PARTY_HIDDEN) as PartyHidden[];

/** What stays hidden of everybody recorded, but for the fields that the form shows of `own`. */
export const keptParties = (
  parties: readonly RelatedParty[],
  own?: string,
  shown: readonly string[] = [],
): KeptValue[] =>
  parties.flatMap((party) =>
    PARTY_HIDDEN_FIELDS.flatMap((field) => {
      const mask = party[field];
      if (mask === null || (party.id === own && shown.includes(field))) return [];
      const who = isKnownKind(party.kind) ? ` (${KIND_WORDS[party.kind].one})` : '';
      return [
        {
          entry: party.id,
          field,
          label: `${PARTY_HIDDEN[field]} of ${party.fullName}${who}`,
          mask,
          as:
            field === 'identificationNumber'
              ? (HOW[party.identificationType ?? ''] ?? 'number')
              : 'contact',
        },
      ];
    }),
  );

/** What a form says under each field whose value on record is hidden. */
export const partyMasks = (party: RelatedParty): Partial<Record<PartyHidden, string>> =>
  Object.fromEntries(
    PARTY_HIDDEN_FIELDS.flatMap((field) => {
      const mask = party[field];
      return mask === null ? [] : [[field, mask]];
    }),
  );
