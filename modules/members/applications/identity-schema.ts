import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
import { isPhoneNumber, PHONE_INVALID } from '@/lib/phone';
import type { MemberIdentifier } from '../record/member-record-contract';
import { dateProblem, isoOf } from './application-schemas';

/**
 * An applicant's identity numbers and contacts: at most one of each type, so each has a field of its
 * own and a blank one means none. A value is checked as the platform cleans it up
 * (`IdentifierNormalisation`) and sent as it was typed.
 */
const canonicalNumber = (value: string) =>
  value.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');

export const NOT_A_NUMBER = 'Use 4 to 30 letters and digits.';

/** A national ID, passport or tax number, where spaces and hyphens do not count. */
export const isDocumentNumber = (value: string) => /^[A-Z0-9]{4,30}$/.test(canonicalNumber(value));

/** A registration or birth certificate number, where `/`, `-` and `.` are part of it. */
export const isRegistrationNumber = (value: string) =>
  /^(?=.*[A-Z0-9])[A-Z0-9/.-]{4,30}$/.test(
    value.normalize('NFKC').toUpperCase().replace(/\s/g, ''),
  );

const checked = (accepts: (value: string) => boolean, message: string) =>
  z
    .string()
    .trim()
    .refine((value) => value === '' || (value.length <= 254 && accepts(value)), message);

/** Free text that is a mask of the platform's, which nobody means to record as the value. */
export const isMasked = (value: string) => value.includes('*');
export const MASKED = 'Part of this is hidden. Type all of it.';

const documentNumber = checked(isDocumentNumber, NOT_A_NUMBER);

const expiry = z.string().superRefine((value, context) => {
  const message = value === '' ? null : dateProblem(value);
  if (message) context.addIssue({ code: 'custom', message });
});

export const identityFormSchema = z
  .object({
    registrationNumber: checked(
      isRegistrationNumber,
      'Use 4 to 30 letters, digits, /, - or a dot.',
    ),
    nationalId: documentNumber,
    nationalIdExpiresOn: expiry,
    passport: documentNumber,
    passportExpiresOn: expiry,
    taxId: documentNumber,
    phone: checked(isPhoneNumber, PHONE_INVALID),
    email: checked(
      (value) => /^[^@\s\p{Cc}\p{Cf}]+@[^@\s\p{Cc}\p{Cf}]+$/u.test(value),
      'Enter an email address, like name@example.org.',
    ).refine((value) => !isMasked(value), MASKED),
  })
  .superRefine((values, context) => {
    for (const field of ['nationalId', 'passport'] as const) {
      if (values[field] === '' && values[`${field}ExpiresOn`] !== '') {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'Enter the number, or clear its expiry date.',
        });
      }
    }
  });
export type IdentityFormValues = z.infer<typeof identityFormSchema>;

/** What a member of each type may hold (`IdentifierType.allowedFor`): a joint member's numbers and
 * phones are the holders' own. */
const FIELDS_BY_TYPE: Record<string, readonly (keyof IdentityFormValues)[]> = {
  JOINT: ['email'],
  GROUP: ['registrationNumber', 'taxId', 'phone', 'email'],
  CORPORATE: ['registrationNumber', 'taxId', 'phone', 'email'],
};
const PERSON_FIELDS: readonly (keyof IdentityFormValues)[] = [
  'nationalId',
  'nationalIdExpiresOn',
  'passport',
  'passportExpiresOn',
  'taxId',
  'phone',
  'email',
];
export const identityFieldsFor = (memberType: string): readonly (keyof IdentityFormValues)[] =>
  FIELDS_BY_TYPE[memberType] ?? PERSON_FIELDS;

const FIELDS = [
  { type: 'REGISTRATION_NUMBER', field: 'registrationNumber' },
  { type: 'NATIONAL_ID', field: 'nationalId', expiry: 'nationalIdExpiresOn' },
  { type: 'PASSPORT', field: 'passport', expiry: 'passportExpiresOn' },
  { type: 'TAX_ID', field: 'taxId' },
  { type: 'PHONE', field: 'phone' },
  { type: 'EMAIL', field: 'email' },
] as const;

/** The types a member of this kind may hold, in the form's order. */
export const identifierTypesFor = (memberType: string): string[] =>
  FIELDS.filter(({ field }) => identityFieldsFor(memberType).includes(field)).map(
    ({ type }) => type,
  );

export const takesExpiry = (type: string): boolean =>
  FIELDS.some((entry) => entry.type === type && 'expiry' in entry);

const BLANK: IdentityFormValues = {
  registrationNumber: '',
  nationalId: '',
  nationalIdExpiresOn: '',
  passport: '',
  passportExpiresOn: '',
  taxId: '',
  phone: '',
  email: '',
};

/** What is wrong with one number or contact by itself, by the rules of the whole form. */
export function identifierProblems(
  type: string,
  value: string,
  expiresOn: string,
): { value?: string; expiresOn?: string } {
  const entry = FIELDS.find((known) => known.type === type);
  if (!entry) return { value: 'Choose what this is.' };
  const dated = 'expiry' in entry ? entry.expiry : null;
  const checked = identityFormSchema.safeParse({
    ...BLANK,
    [entry.field]: value,
    ...(dated && { [dated]: expiresOn }),
  });
  const said = (field: string | null) =>
    checked.error?.issues.find(({ path }) => path[0] === field)?.message;
  return { value: said(entry.field), expiresOn: said(dated) };
}

/** The form's field for a type of identifier, where it has one. */
export const identityFieldOf = (type: string) =>
  FIELDS.find((entry) => entry.type === type)?.field ?? null;

export function identityDefaults(identifiers: readonly MemberIdentifier[]): IdentityFormValues {
  const held = (type: string) => identifiers.find((identifier) => identifier.type === type);
  return {
    registrationNumber: held('REGISTRATION_NUMBER')?.value ?? '',
    nationalId: held('NATIONAL_ID')?.value ?? '',
    nationalIdExpiresOn: isoOf(held('NATIONAL_ID')?.expiresOn ?? null),
    passport: held('PASSPORT')?.value ?? '',
    passportExpiresOn: isoOf(held('PASSPORT')?.expiresOn ?? null),
    taxId: held('TAX_ID')?.value ?? '',
    phone: held('PHONE')?.value ?? '',
    email: held('EMAIL')?.value ?? '',
  };
}

export const identifierWire = (type: string, value: string, expiresOn: string | null) => ({
  identifier_type: type,
  value,
  ...(expiresOn ? { expires_on: expiresOn } : {}),
});

/** The whole set the member is to hold (`PUT` replaces it): the form's own, and any stored one of a
 * type the form has no field for. */
export function identityWire(
  values: IdentityFormValues,
  identifiers: readonly MemberIdentifier[],
): Record<string, string>[] {
  const shown: readonly string[] = FIELDS.map(({ type }) => type);
  return [
    ...FIELDS.flatMap((entry) =>
      values[entry.field] === ''
        ? []
        : [
            identifierWire(
              entry.type,
              values[entry.field],
              'expiry' in entry ? isoToBusinessDate(values[entry.expiry]) : null,
            ),
          ],
    ),
    ...identifiers
      .filter(({ type }) => !shown.includes(type))
      .map(({ type, value, expiresOn }) => identifierWire(type, value, expiresOn)),
  ];
}
