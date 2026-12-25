import { z } from 'zod';
import { businessDateDay, DAY_MS, isoToBusinessDate } from '@/lib/business-date';
import { uuidSchema } from '@/lib/api/wire';
import { MEMBER_TYPES } from '@/modules/administration/bylaws/bylaw-contract';
import type { MemberAddress, MemberRecord } from '../record/member-record-contract';

/**
 * The application's forms, shared by React Hook Form and the Server Actions, with the platform's own
 * bounds (`MemberApiDtos`). A blank optional value is `''` here and left out of the request, where
 * the platform refuses a blank and clears what is missing.
 */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${String(max)} characters.`);
export const requiredText = (max: number, message: string) => text(max).min(1, message);

/** The names joined, as the platform stores and measures them (`display_name`, 200). */
function namesFit(
  names: { firstName: string; middleName: string; lastName: string },
  context: z.RefinementCtx,
): void {
  const joined = [names.firstName, names.middleName, names.lastName].filter(Boolean).join(' ');
  if (Array.from(joined).length > 200) {
    context.addIssue({
      code: 'custom',
      path: ['lastName'],
      message: 'The names together can be at most 200 characters.',
    });
  }
}

const membershipFields = {
  homeBranchId: z
    .string()
    .refine((value) => uuidSchema.safeParse(value).success, 'Choose a home branch.'),
  preferredLanguage: z.string().regex(/^([a-z]{2})?$/, 'Choose a language.'),
};

const FIRST_NAME = 'Enter the first name.';
const LAST_NAME = 'Enter the last name.';
const ENTITY_NAME = 'Enter the name.';

/** A person has three names, and every other member one. Only the chosen type's are checked. */
export const startFormSchema = z
  .object({
    memberType: z.enum(MEMBER_TYPES),
    firstName: text(100),
    middleName: text(100),
    lastName: text(100),
    name: text(200),
    ...membershipFields,
  })
  .superRefine((values, context) => {
    const need = (field: 'firstName' | 'lastName' | 'name', message: string) => {
      if (values[field] === '') context.addIssue({ code: 'custom', path: [field], message });
    };
    if (values.memberType !== 'INDIVIDUAL') {
      need('name', ENTITY_NAME);
      return;
    }
    need('firstName', FIRST_NAME);
    need('lastName', LAST_NAME);
    namesFit(values, context);
  });
export type StartFormValues = z.infer<typeof startFormSchema>;

/** The name and membership of a member who is not one person. */
export const entityFormSchema = z.object({
  name: requiredText(200, ENTITY_NAME),
  ...membershipFields,
});
export type EntityFormValues = z.infer<typeof entityFormSchema>;

/** The platform's own day (UTC), wherever the browser is: it names no field when it refuses a date. */
const platformToday = () => Math.floor(Date.now() / DAY_MS);

/** What is wrong with a date an `<input type="date">` holds, or `null`. */
export function dateProblem(value: string): string | null {
  // First: a year typed halfway, such as 0199, is no day the platform counts.
  if (/^\d{4}-/.test(value) && value < '1900') return 'Check the year.';
  const wire = isoToBusinessDate(value);
  return wire === null || businessDateDay(wire) === null ? 'Enter a date.' : null;
}

/** The same for a date of birth, which can't be in the future. */
export function birthDateProblem(value: string): string | null {
  const problem = dateProblem(value);
  if (problem !== null) return problem;
  const day = businessDateDay(isoToBusinessDate(value) ?? '');
  return day !== null && day > platformToday() ? "A date of birth can't be in the future." : null;
}

const dateOfBirth = z.string().superRefine((value, context) => {
  const message = value === '' ? null : birthDateProblem(value);
  if (message) context.addIssue({ code: 'custom', message });
});

const country = z.string().regex(/^([A-Z]{2})?$/, 'Choose a country.');

export const personalFormSchema = z
  .object({
    firstName: requiredText(100, FIRST_NAME),
    middleName: text(100),
    lastName: requiredText(100, LAST_NAME),
    ...membershipFields,
    dateOfBirth,
    placeOfBirth: text(100),
    gender: z.string(),
    maritalStatus: z.string(),
    nationality: country,
    occupation: text(100),
  })
  .superRefine(namesFit);
export type PersonalFormValues = z.infer<typeof personalFormSchema>;

const ADDRESS_PARTS = ['line1', 'line2', 'locality', 'region', 'postalCode'] as const;

const addressFields = z
  .object({
    line1: text(200),
    line2: text(200),
    locality: text(100),
    region: text(100),
    postalCode: text(20),
    countryCode: country,
  })
  .superRefine((address, context) => {
    if (!isWritten(address)) return;
    if (!address.line1) {
      context.addIssue({
        code: 'custom',
        path: ['line1'],
        message: 'Enter the first line, or clear the rest of this address.',
      });
    }
    if (!address.countryCode) {
      context.addIssue({ code: 'custom', path: ['countryCode'], message: 'Choose a country.' });
    }
  });
export type AddressFormValues = z.infer<typeof addressFields>;

export const addressesFormSchema = z.object({ physical: addressFields, postal: addressFields });
export type AddressesFormValues = z.infer<typeof addressesFormSchema>;

/** The country alone, which the form fills in itself, is no address. */
function isWritten(address: Record<(typeof ADDRESS_PARTS)[number], string>): boolean {
  return ADDRESS_PARTS.some((part) => address[part] !== '');
}

/** The entries that have a value: an optional one that is blank or `null` is left out. */
export function present(entries: Record<string, string | null>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(entries).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}

export function personWire(
  values: Omit<PersonalFormValues, 'homeBranchId' | 'preferredLanguage'>,
): Record<string, string> {
  return present({
    first_name: values.firstName,
    middle_name: values.middleName,
    last_name: values.lastName,
    date_of_birth: isoToBusinessDate(values.dateOfBirth),
    place_of_birth: values.placeOfBirth,
    occupation: values.occupation,
    gender: values.gender,
    marital_status: values.maritalStatus,
    nationality: values.nationality,
  });
}

const FORM_TYPES = { physical: 'PHYSICAL', postal: 'POSTAL' } as const;
export type AddressKind = keyof typeof FORM_TYPES;
export const ADDRESS_TITLES: Record<AddressKind, string> = {
  physical: 'Physical address',
  postal: 'Postal address',
};
export const isAddressKind = (kind: string): kind is AddressKind =>
  Object.keys(FORM_TYPES).includes(kind);

const addressWire = (type: string, address: Omit<MemberAddress, 'type'> | AddressFormValues) =>
  present({
    address_type: type,
    line1: address.line1,
    line2: address.line2,
    locality: address.locality,
    region: address.region,
    postal_code: address.postalCode,
    country_code: address.countryCode,
  });

/** The addresses the form holds, and any stored one of a type it has no fields for. */
export function addressesWire(
  values: AddressesFormValues,
  member: Pick<MemberRecord, 'addresses'>,
): Record<string, string>[] {
  const shown: readonly string[] = Object.values(FORM_TYPES);
  return [
    ...(['physical', 'postal'] as const).flatMap((kind) =>
      isWritten(values[kind]) ? [addressWire(FORM_TYPES[kind], values[kind])] : [],
    ),
    ...storedAddressesWire({
      addresses: member.addresses.filter(({ type }) => !shown.includes(type)),
    }),
  ];
}

type StoredNames = Pick<MemberRecord, 'person' | 'displayName'>;

/** What is stored, sent back unchanged by the form that edits the other half (one route, `PUT`,
 * replaces both). */
export function storedNamesWire({ person, displayName }: StoredNames) {
  if (person === null) return { name: displayName };
  return {
    person: present({
      first_name: person.firstName,
      middle_name: person.middleName,
      last_name: person.lastName,
      date_of_birth: person.dateOfBirth,
      place_of_birth: person.placeOfBirth,
      occupation: person.occupation,
      gender: person.gender,
      marital_status: person.maritalStatus,
      nationality: person.nationality,
    }),
  };
}

export function storedAddressesWire(
  member: Pick<MemberRecord, 'addresses'>,
): Record<string, string>[] {
  return member.addresses.map((address) => addressWire(address.type, address));
}

/** A stored `dd-MM-yyyy` date as an `<input type="date">` holds it. */
export const isoOf = (date: string | null) => date?.split('-').reverse().join('-') ?? '';

export function personalDefaults(
  member: Pick<MemberRecord, 'person' | 'homeBranchId' | 'preferredLanguage'>,
): PersonalFormValues {
  const { person } = member;
  return {
    firstName: person?.firstName ?? '',
    middleName: person?.middleName ?? '',
    lastName: person?.lastName ?? '',
    dateOfBirth: isoOf(person?.dateOfBirth ?? null),
    placeOfBirth: person?.placeOfBirth ?? '',
    gender: person?.gender ?? '',
    maritalStatus: person?.maritalStatus ?? '',
    nationality: person?.nationality ?? '',
    occupation: person?.occupation ?? '',
    homeBranchId: member.homeBranchId,
    preferredLanguage: member.preferredLanguage,
  };
}

export const entityDefaults = (
  member: Pick<MemberRecord, 'displayName' | 'homeBranchId' | 'preferredLanguage'>,
): EntityFormValues => ({
  name: member.displayName,
  homeBranchId: member.homeBranchId,
  preferredLanguage: member.preferredLanguage,
});

/** `countryCode` is the country an address that isn't recorded yet starts on, or `''`. */
export function addressesDefaults(
  member: Pick<MemberRecord, 'addresses'>,
  countryCode: string,
): AddressesFormValues {
  const of = (type: string): AddressFormValues => {
    const address = member.addresses.find((candidate) => candidate.type === type);
    return {
      line1: address?.line1 ?? '',
      line2: address?.line2 ?? '',
      locality: address?.locality ?? '',
      region: address?.region ?? '',
      postalCode: address?.postalCode ?? '',
      countryCode: address?.countryCode ?? countryCode,
    };
  };
  return { physical: of(FORM_TYPES.physical), postal: of(FORM_TYPES.postal) };
}
