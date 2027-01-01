import type { LoanRules, LoanVersion } from './loan-product-contract';

/** Rules for the unit tests of this folder. */
export const ID = '64000000-0000-4000-8000-000000000001';

export const RULES: LoanRules = {
  amountMin: '5000.00',
  amountMax: '500000.00',
  method: 'REDUCING_ANNUITY',
  annualRate: '12',
  lateInterest: 'ACTUAL_BALANCE',
  dayCount: 'ACTUAL_365',
  frequency: 'MONTHLY',
  instalmentsMin: 3,
  instalmentsMax: 36,
  principalGrace: 0,
  interestGrace: 0,
  dueDay: 5,
  firstInstalmentDays: 15,
  roundingStep: '1.00',
  allocationOrder: ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'],
  prepayment: 'REDUCE_TERM',
  checks: [
    { type: 'DEPOSIT_MULTIPLE', limit: '3' },
    { type: 'SHARES', limit: '20000.00' },
  ],
  route: ['APPRAISAL', 'EMPLOYER_CONFIRMATION'],
  newMemberMonths: 12,
  security: [{ kind: 'DEPOSITS', coverPercent: '30' }],
  charges: [
    {
      code: 'PROCESSING',
      name: 'Processing fee',
      basis: 'PERCENT',
      value: '1',
      minimum: '200.00',
      maximum: null,
      timing: 'DEDUCTED',
      role: 'FEES',
    },
  ],
  penalty: {
    basis: 'PERCENT',
    value: '5',
    base: 'INSTALMENT',
    graceDays: 7,
    monthly: true,
    maximum: '2000.00',
  },
  offerDays: 14,
  topUpAllowed: true,
  tranchesAllowed: false,
  authorityReference: null,
  mappingSetId: ID,
  policyId: ID,
};

export const versionFixture = (over: Partial<LoanVersion> = {}): LoanVersion => ({
  id: ID,
  productId: ID,
  versionNumber: 1,
  currencyCode: 'KES',
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  rules: RULES,
  status: 'APPROVED',
  proposedBy: ID,
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  ...over,
});
