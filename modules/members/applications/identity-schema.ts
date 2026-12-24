import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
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

const documentNumber = checked(isDocumentNumber, NOT_A_NUMBER);

const expiry = z.string().superRefine((value, context) => {
  const message = value === '' ? null : dateProblem(value);
  if (message) context.addIssue({ code: 'custom', message });
});

export const identityFormSchema = z
  .object({
    nationalId: documentNumber,
    nationalIdExpiresOn: expiry,
    passport: documentNumber,
    passportExpiresOn: expiry,
    taxId: documentNumber,
    // The platform also checks its length for the country, which only it knows.
    phone: checked(
      (value) => /^\+?[0-9 ().-]{3,30}$/.test(value.normalize('NFKC').trim()),
      'Use digits, with + and the country code if it is from another country.',
    ),
    email: checked(
      (value) => /^[^@\s\p{Cc}\p{Cf}]+@[^@\s\p{Cc}\p{Cf}]+$/u.test(value),
      'Enter an email address, like name@example.org.',
    ),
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

const FIELDS = [
  { type: 'NATIONAL_ID', field: 'nationalId', expiry: 'nationalIdExpiresOn' },
  { type: 'PASSPORT', field: 'passport', expiry: 'passportExpiresOn' },
  { type: 'TAX_ID', field: 'taxId' },
  { type: 'PHONE', field: 'phone' },
  { type: 'EMAIL', field: 'email' },
] as const;

export function identityDefaults(identifiers: readonly MemberIdentifier[]): IdentityFormValues {
  const held = (type: string) => identifiers.find((identifier) => identifier.type === type);
  return {
    nationalId: held('NATIONAL_ID')?.value ?? '',
    nationalIdExpiresOn: isoOf(held('NATIONAL_ID')?.expiresOn ?? null),
    passport: held('PASSPORT')?.value ?? '',
    passportExpiresOn: isoOf(held('PASSPORT')?.expiresOn ?? null),
    taxId: held('TAX_ID')?.value ?? '',
    phone: held('PHONE')?.value ?? '',
    email: held('EMAIL')?.value ?? '',
  };
}

const identifierWire = (type: string, value: string, expiresOn: string | null) => ({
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
