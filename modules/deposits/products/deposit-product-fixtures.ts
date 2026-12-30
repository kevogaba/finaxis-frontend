import type { ProductRules, SavingsRules } from './deposit-product-contract';

/** Rules for the unit tests of this folder. */
const ID = '60000000-0000-4000-8000-000000000001';

export const SAVINGS: SavingsRules = {
  interestPayment: 'MONTHLY',
  rateTiers: [
    { from: '0.00', rate: '2' },
    { from: '50000.00', rate: '4' },
  ],
  tierMethod: 'WHOLE',
  minimumBalance: '500.00',
  withdrawalLimitCount: 4,
  withdrawalsFrom: null,
  withdrawalsTo: null,
  charges: { withdrawal: '30.00', monthly: null, belowMinimum: '50.00' },
  dormancyMonths: 12,
  termMonthsMin: null,
  termMonthsMax: null,
  callNoticeDays: null,
  earlyInterestPercent: null,
};

export const rulesFixture = (over: Partial<ProductRules> = {}): ProductRules => ({
  id: ID,
  versionNumber: 1,
  status: 'APPROVED',
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  currencyCode: 'KES',
  dayCount: 'ACTUAL_365',
  minimumInterestBalance: '1000.00',
  mappingSetId: ID,
  proposedBy: ID,
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  productId: ID,
  savings: SAVINGS,
  ...over,
});
