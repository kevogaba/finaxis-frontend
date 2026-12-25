import { describe, expect, it } from 'vitest';
import { checkSource, documentLabel, needsCheck, proofOf } from './verification-rules';

describe('proofOf', () => {
  it('knows the one document that proves each number', () => {
    expect(proofOf('NATIONAL_ID')).toBe('NATIONAL_ID_CARD');
    expect(proofOf('PASSPORT')).toBe('PASSPORT');
    expect(proofOf('TAX_ID')).toBe('TAX_CERTIFICATE');
    expect(proofOf('REGISTRATION_NUMBER')).toBe('REGISTRATION_CERTIFICATE');
    expect(proofOf('PHONE')).toBeNull();
    expect(documentLabel('NATIONAL_ID_CARD')).toBe('National ID card');
    expect(documentLabel('TAX_CERTIFICATE')).toBe('Tax certificate');
  });
});

describe('needsCheck', () => {
  it('asks for every number that is not verified, and never for a contact', () => {
    expect(needsCheck({ type: 'NATIONAL_ID', verificationStatus: 'UNVERIFIED' })).toBe(true);
    expect(needsCheck({ type: 'TAX_ID', verificationStatus: 'FAILED' })).toBe(true);
    expect(needsCheck({ type: 'TAX_ID', verificationStatus: 'VERIFIED' })).toBe(false);
    expect(needsCheck({ type: 'EMAIL', verificationStatus: 'UNVERIFIED' })).toBe(false);
  });
});

describe('checkSource', () => {
  it('says who checked, and why not the register the pack names', () => {
    expect(checkSource('MANUAL', null)).toBe('By hand');
    expect(checkSource('MANUAL', 'SOURCE_NOT_CONFIGURED')).toBe(
      'By hand: the register the regulations name is not connected',
    );
    expect(checkSource('NIDA', null)).toBe('NIDA');
    expect(checkSource('IPRS', null)).toBe('IPRS');
  });
});
