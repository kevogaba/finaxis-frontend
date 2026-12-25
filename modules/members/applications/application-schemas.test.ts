import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberRecord } from '../record/member-record-contract';
import {
  addressesDefaults,
  addressesFormSchema,
  addressesWire,
  personWire,
  personalDefaults,
  personalFormSchema,
  startFormSchema,
  storedAddressesWire,
  storedNamesWire,
} from './application-schemas';

const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';
const start = {
  memberType: 'INDIVIDUAL',
  firstName: 'Neema',
  middleName: '',
  lastName: 'Example',
  name: '',
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: '',
};
const personal = {
  ...start,
  dateOfBirth: '',
  placeOfBirth: '',
  gender: '',
  maritalStatus: '',
  nationality: '',
  occupation: '',
};
const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('startFormSchema', () => {
  it('needs a first name, a last name and a home branch', () => {
    expect(
      issues(
        startFormSchema.safeParse({ ...start, firstName: ' ', lastName: '', homeBranchId: '' }),
      ),
    ).toEqual({
      firstName: 'Enter the first name.',
      lastName: 'Enter the last name.',
      homeBranchId: 'Choose a home branch.',
    });
  });

  it('keeps each name to 100 characters and all of them to 200', () => {
    const long = 'a'.repeat(100);
    expect(issues(startFormSchema.safeParse({ ...start, firstName: `${long}a` })).firstName).toBe(
      'Use at most 100 characters.',
    );
    expect(
      issues(
        startFormSchema.safeParse({ ...start, firstName: long, middleName: 'b', lastName: long }),
      ).lastName,
    ).toBe('The names together can be at most 200 characters.');
    expect(
      startFormSchema.safeParse({ ...start, firstName: long, lastName: 'b'.repeat(99) }).success,
    ).toBe(true);
  });
});

describe('startFormSchema for a member who is not one person', () => {
  const group = { ...start, memberType: 'GROUP', firstName: '', lastName: '', name: 'Umoja Group' };

  it('needs the one name, and none of a person’s', () => {
    expect(startFormSchema.safeParse(group).success).toBe(true);
    expect(issues(startFormSchema.safeParse({ ...group, name: ' ' }))).toEqual({
      name: 'Enter the name.',
    });
  });

  it('asks nothing of a name typed before the type was changed', () => {
    expect(startFormSchema.safeParse({ ...group, firstName: 'Neema' }).success).toBe(true);
    expect(startFormSchema.safeParse({ ...start, name: 'Umoja Group' }).success).toBe(true);
  });
});

describe('personalFormSchema', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T22:30:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes only the names and the branch', () => {
    expect(personalFormSchema.safeParse(personal).success).toBe(true);
  });

  it('takes a date of birth up to today, wherever today is', () => {
    const on = (dateOfBirth: string) =>
      issues(personalFormSchema.safeParse({ ...personal, dateOfBirth })).dateOfBirth;
    expect(on('2026-12-24')).toBeUndefined();
    // The platform's own day, wherever the browser is: it names no field when it refuses a date.
    expect(on('2026-12-25')).toBe("A date of birth can't be in the future.");
    expect(on('0198-02-01')).toBe('Check the year.');
    expect(on('2025-02-30')).toBe('Enter a date.');
  });
});

describe('personWire', () => {
  it('leaves out what is blank, and sends the date as the platform writes it', () => {
    expect(personWire({ ...personal, dateOfBirth: '1990-02-01', gender: 'FEMALE' })).toEqual({
      first_name: 'Neema',
      last_name: 'Example',
      date_of_birth: '01-02-1990',
      gender: 'FEMALE',
    });
  });
});

const member = {
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: 'sw',
  person: {
    firstName: 'Amina',
    middleName: null,
    lastName: 'Draftee',
    dateOfBirth: '01-02-1990',
    placeOfBirth: 'Kisumu',
    occupation: null,
    gender: 'A_NEW_VALUE',
    maritalStatus: null,
    nationality: 'KE',
  },
  addresses: [
    {
      type: 'POSTAL',
      line1: 'P.O. Box 1',
      line2: null,
      locality: 'Kisumu',
      region: null,
      postalCode: '40100',
      countryCode: 'KE',
    },
    {
      type: 'A_NEW_TYPE',
      line1: 'Stall 4',
      line2: null,
      locality: null,
      region: null,
      postalCode: null,
      countryCode: 'TZ',
    },
  ],
} as unknown as MemberRecord;

describe('what a save sends back', () => {
  it('returns the stored person as it was read, a value this form does not know included', () => {
    expect(storedNamesWire(member)).toEqual({
      person: {
        first_name: 'Amina',
        last_name: 'Draftee',
        date_of_birth: '01-02-1990',
        place_of_birth: 'Kisumu',
        gender: 'A_NEW_VALUE',
        nationality: 'KE',
      },
    });
    expect({ person: personWire(personalDefaults(member)) }).toEqual(storedNamesWire(member));
  });

  it('returns the one name of a member who is not a person', () => {
    expect(storedNamesWire({ person: null, displayName: 'Umoja Group' })).toEqual({
      name: 'Umoja Group',
    });
  });

  it('returns the stored addresses as they were read', () => {
    expect(storedAddressesWire(member)).toEqual([
      {
        address_type: 'POSTAL',
        line1: 'P.O. Box 1',
        locality: 'Kisumu',
        postal_code: '40100',
        country_code: 'KE',
      },
      { address_type: 'A_NEW_TYPE', line1: 'Stall 4', country_code: 'TZ' },
    ]);
  });
});

describe('the addresses form', () => {
  const blank = addressesDefaults({ ...member, addresses: [] }, 'KE');

  it('opens on what is stored, and on the given country where nothing is', () => {
    const values = addressesDefaults(member, 'KE');
    expect(values.postal).toMatchObject({ line1: 'P.O. Box 1', line2: '', postalCode: '40100' });
    expect(values.physical).toMatchObject({ line1: '', countryCode: 'KE' });
  });

  it('takes a blank address as none, whatever its country says', () => {
    expect(addressesFormSchema.safeParse(blank).success).toBe(true);
    expect(addressesWire(blank, { ...member, addresses: [] })).toEqual([]);
  });

  it('needs a first line and a country once anything is written', () => {
    expect(
      issues(
        addressesFormSchema.safeParse({
          ...blank,
          physical: { ...blank.physical, locality: 'Kisumu', countryCode: '' },
        }),
      ),
    ).toEqual({
      'physical.line1': 'Enter the first line, or clear the rest of this address.',
      'physical.countryCode': 'Choose a country.',
    });
  });

  it('keeps an address of a type this form does not show', () => {
    const values = addressesDefaults(member, 'KE');
    expect(addressesWire(values, member)).toEqual(storedAddressesWire(member));
  });
});
