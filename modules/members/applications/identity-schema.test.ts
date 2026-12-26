import { describe, expect, it } from 'vitest';
import type { MemberIdentifier } from '../record/member-record-contract';
import {
  identityDefaults,
  identityFieldsFor,
  identityFormSchema,
  identityWire,
  type IdentityFormValues,
} from './identity-schema';
import { PHONE_INVALID } from '@/lib/phone';

const blank: IdentityFormValues = {
  registrationNumber: '',
  nationalId: '',
  nationalIdExpiresOn: '',
  passport: '',
  passportExpiresOn: '',
  taxId: '',
  phone: '',
  email: '',
};
const problems = (over: Partial<IdentityFormValues>) => {
  const parsed = identityFormSchema.safeParse({ ...blank, ...over });
  return parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map(({ path, message }) => [path.join('.'), message]));
};
const held = (type: string, value: string, expiresOn: string | null = null): MemberIdentifier => ({
  id: `id-${type}`,
  type,
  value,
  verificationStatus: 'UNVERIFIED',
  expiresOn,
});

describe('identityFieldsFor', () => {
  it('asks each type of member for what the platform lets it hold', () => {
    expect(identityFieldsFor('INDIVIDUAL')).not.toContain('registrationNumber');
    expect(identityFieldsFor('JOINT')).toEqual(['email']);
    for (const type of ['GROUP', 'CORPORATE']) {
      expect(identityFieldsFor(type)).toEqual(['registrationNumber', 'taxId', 'phone', 'email']);
    }
  });

  it('checks a registration number, and sends it', () => {
    expect(problems({ registrationNumber: 'CS/12-34.5' })).toEqual({});
    expect(problems({ registrationNumber: '12' })).toHaveProperty('registrationNumber');
    expect(identityWire({ ...blank, registrationNumber: 'CS/1234' }, [])).toEqual([
      { identifier_type: 'REGISTRATION_NUMBER', value: 'CS/1234' },
    ]);
    expect(identityDefaults([held('REGISTRATION_NUMBER', 'CS/1234')]).registrationNumber).toBe(
      'CS/1234',
    );
  });
});

describe('identityFormSchema', () => {
  it('needs nothing, and takes numbers as people write them', () => {
    expect(problems({})).toEqual({});
    expect(
      problems({
        nationalId: ' 1234-5678 ',
        nationalIdExpiresOn: '2030-12-31',
        passport: 'ak 012345',
        taxId: 'a00-123',
        phone: '+254700000101',
        email: 'Neema@Example.org',
      }),
    ).toEqual({});
  });

  it('says what cannot be right, at its field', () => {
    expect(problems({ nationalId: '123', passport: 'AK/01234', taxId: 'x'.repeat(31) })).toEqual({
      nationalId: 'Use 4 to 30 letters and digits.',
      passport: 'Use 4 to 30 letters and digits.',
      taxId: 'Use 4 to 30 letters and digits.',
    });
    expect(problems({ phone: 'call me', email: 'neema' })).toEqual({
      phone: PHONE_INVALID,
      email: 'Enter an email address, like name@example.org.',
    });
  });

  it('never takes an email address as the platform hides it', () => {
    expect(problems({ email: 'n***@example.org' })).toEqual({
      email: 'Part of this is hidden. Type all of it.',
    });
  });

  it('takes only a whole phone number, as E.164', () => {
    for (const phone of ['0700 000 101', '+25470000010', '+254312000140']) {
      expect(problems({ phone }), phone).toEqual({ phone: PHONE_INVALID });
    }
  });

  it('refuses an expiry date without its number, and one that is no date', () => {
    expect(problems({ passportExpiresOn: '2030-01-01' })).toEqual({
      passport: 'Enter the number, or clear its expiry date.',
    });
    expect(problems({ nationalId: '12345678', nationalIdExpiresOn: '0030-01-01' })).toEqual({
      nationalIdExpiresOn: 'Check the year.',
    });
  });
});

describe('identityDefaults and identityWire', () => {
  it('opens on what is held', () => {
    expect(
      identityDefaults([held('NATIONAL_ID', '12345678', '31-12-2030'), held('PHONE', '+254700')]),
    ).toEqual({
      ...blank,
      nationalId: '12345678',
      nationalIdExpiresOn: '2030-12-31',
      phone: '+254700',
    });
  });

  it('sends the whole set, without the blanks, and keeps a type it has no field for', () => {
    expect(
      identityWire(
        {
          ...blank,
          nationalId: '12345678',
          nationalIdExpiresOn: '2030-12-31',
          email: 'neema@example.org',
        },
        [held('PASSPORT', 'AK012345'), held('A_NEW_TYPE', 'N1', '01-02-2031')],
      ),
    ).toEqual([
      { identifier_type: 'NATIONAL_ID', value: '12345678', expires_on: '31-12-2030' },
      { identifier_type: 'EMAIL', value: 'neema@example.org' },
      { identifier_type: 'A_NEW_TYPE', value: 'N1', expires_on: '01-02-2031' },
    ]);
  });
});
