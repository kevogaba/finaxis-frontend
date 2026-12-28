import { describe, expect, it } from 'vitest';
import type { AdmissionFee } from './fee-contract';
import { admissionBlock, feeSentence, feeSummary, feeWarning } from './fee-rules';

const fee = (over: Partial<AdmissionFee> = {}): AdmissionFee => ({
  state: 'DUE',
  amount: '500.00',
  currencyCode: 'KES',
  bylawVersionNumber: 2,
  paymentReferenceRecorded: true,
  problems: [],
  warnings: [],
  otherMembersWithReference: 0,
  journal: null,
  ...over,
});

describe('feeSummary', () => {
  it('says what a member is, or was, charged', () => {
    expect(feeSummary(fee())).toMatch(/^KES.500\.00, posted to the accounts at admission$/);
    expect(feeSummary(fee({ state: 'POSTED' }))).toMatch(/^KES.500\.00, posted to the accounts$/);
    expect(feeSummary(fee({ state: 'NONE', amount: '0', currencyCode: 'KES' }))).toBe('None');
    expect(feeSummary(fee({ state: 'NONE', amount: null, currencyCode: null }))).toBe('None');
    expect(
      feeSummary(
        fee({
          state: 'UNKNOWN',
          amount: null,
          currencyCode: null,
          problems: ['member.bylaw_version_missing'],
        }),
      ),
    ).toMatch(/^Not known: .*by-laws/);
  });
});

describe('admissionBlock', () => {
  it('is what the platform would refuse the admission for', () => {
    expect(admissionBlock(fee())).toBeNull();
    expect(admissionBlock(fee({ state: 'NONE' }))).toBeNull();
    expect(admissionBlock(fee({ problems: ['member.admission_branch_not_selected'] }))).toBe(
      'To admit this applicant, choose their home branch at the top of the page.',
    );
    expect(admissionBlock(fee({ problems: ['member.payment_reference_missing'] }))).toMatch(
      /no payment reference/,
    );
    expect(admissionBlock(fee({ problems: ['member.admission_fee_not_held'] }))).toMatch(
      /Record it under Payments, and it is held for them/,
    );
    expect(admissionBlock(fee({ problems: ['member.admission_fee_not_cleared'] }))).toMatch(
      /posting rule/,
    );
    expect(
      admissionBlock(fee({ state: 'UNKNOWN', problems: ['member.business_date_missing'] })),
    ).toMatch(/^This applicant can’t be admitted yet: .*business date/);
    expect(admissionBlock(fee({ problems: ['member.new_one'] }))).toMatch(/can’t be admitted yet/);
  });
});

describe('feeSentence', () => {
  it('tells who admits what is posted', () => {
    expect(feeSentence(fee())).toMatch(/^The entrance fee of KES.500\.00 is posted/);
    expect(feeSentence(fee({ state: 'NONE' }))).toBe('No entrance fee is charged.');
    expect(feeSentence(null)).toMatch(/^An entrance fee in the by-laws is posted/);
  });
});

describe('feeWarning', () => {
  it('counts the others with the same payment reference', () => {
    const used = (count: number) =>
      feeWarning(
        fee({ warnings: ['PAYMENT_REFERENCE_ALREADY_USED'], otherMembersWithReference: count }),
      );
    expect(feeWarning(fee())).toBeNull();
    expect(used(1)).toMatch(/^1 other member or application has the same payment reference/);
    expect(used(3)).toMatch(/^3 other members or applications have the same payment reference/);
  });
});
