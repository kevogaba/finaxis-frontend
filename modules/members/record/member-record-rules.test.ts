import { describe, expect, it } from 'vitest';
import type { RelatedParty } from './member-record-contract';
import {
  addressLines,
  checkLabel,
  identifierTypeLabel,
  nomineeShareTotal,
  partiesOfKind,
  registerHref,
} from './member-record-rules';

function party(kind: string, allocationPercent: string | null = null): RelatedParty {
  return {
    id: '1e300000-0000-4000-8000-000000000001',
    kind,
    fullName: 'Otieno Sample',
    relationship: 'Spouse',
    contact: null,
    allocationPercent,
    dateOfBirth: null,
    guardianName: null,
    guardianContact: null,
    identificationType: null,
    identificationNumber: null,
  };
}

describe('identifierTypeLabel', () => {
  it.each([
    ['NATIONAL_ID', 'National ID'],
    ['PASSPORT', 'Passport'],
    ['TAX_ID', 'Tax number'],
    ['REGISTRATION_NUMBER', 'Registration number'],
    ['PHONE', 'Phone'],
    ['EMAIL', 'Email'],
    ['BIRTH_CERTIFICATE', 'Birth certificate'],
    ['VOTER_CARD', 'Voter card'],
  ])('names %s', (type, label) => {
    expect(identifierTypeLabel(type)).toBe(label);
  });
});

describe('checkLabel', () => {
  it.each([
    ['NATIONAL_ID', 'UNVERIFIED', 'Not checked'],
    ['NATIONAL_ID', 'VERIFIED', 'Verified'],
    ['TAX_ID', 'FAILED', 'Not verified'],
    // The platform never checks these, so "Not checked" would promise a step that does not exist.
    ['PHONE', 'UNVERIFIED', null],
    ['EMAIL', 'UNVERIFIED', null],
    ['PASSPORT', 'EXPIRED_CHECK', 'Expired check'],
  ])('%s %s reads %s', (type, status, label) => {
    expect(checkLabel(type, status)).toBe(label);
  });
});

describe('addressLines', () => {
  it('leaves out what is not recorded and names the country', () => {
    expect(
      addressLines({
        type: 'POSTAL',
        line1: 'P.O. Box 100',
        line2: null,
        locality: 'Kisumu',
        region: null,
        postalCode: '40100',
        countryCode: 'KE',
      }),
    ).toEqual(['P.O. Box 100', 'Kisumu, 40100', 'Kenya']);
    expect(
      addressLines({
        type: 'PHYSICAL',
        line1: '12 Example Road',
        line2: 'Flat 3',
        locality: null,
        region: null,
        postalCode: null,
        countryCode: 'TZ',
      }),
    ).toEqual(['12 Example Road', 'Flat 3', 'Tanzania']);
  });
});

describe('nominees', () => {
  it('sums shares in hundredths, never as floats', () => {
    const thirds = ['33.33', '33.33', '33.34'].map((share) => party('NOMINEE', share));
    expect(nomineeShareTotal(thirds)).toBe('100.00');
    expect(nomineeShareTotal([party('NOMINEE', '0.10'), party('NOMINEE', '0.20')])).toBe('0.30');
  });

  it('picks one kind, in the platform’s order', () => {
    const parties = [party('NOMINEE', '60.00'), party('NEXT_OF_KIN'), party('NOMINEE', '40.00')];
    expect(partiesOfKind(parties, 'NOMINEE').map((one) => one.allocationPercent)).toEqual([
      '60.00',
      '40.00',
    ]);
  });
});

describe('registerHref', () => {
  it.each([
    ['ACTIVE', '/members'],
    ['DORMANT', '/members?status=DORMANT'],
    ['EXITED', '/members?status=EXITED'],
    // Not on the Register: its first page.
    ['DRAFT', '/members'],
  ])('goes back from %s to %s', (status, href) => {
    expect(registerHref(status)).toBe(href);
  });
});
