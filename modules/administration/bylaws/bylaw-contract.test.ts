import { describe, expect, it } from 'vitest';
import { bylawVersionSchema } from './bylaw-contract';

const wire = {
  id: '0195f2a0-1111-7000-8000-000000000001',
  version_number: 2,
  status: 'APPROVED',
  effective_from: '01-01-2027',
  effective_to: null,
  parameters: {
    entrance_fee: { amount: '500', currency: 'KES' },
    exit_notice_days: 60,
    dormancy_months: 12,
    allowed_member_types: ['INDIVIDUAL', 'GROUP'],
  },
  proposed_by: '0195f2a0-1111-7000-8000-0000000000aa',
  proposed_at: '2026-12-01T09:00:00Z',
  decided_by: '0195f2a0-1111-7000-8000-0000000000bb',
  decided_at: '2026-12-02T09:00:00Z',
  decision_reason: null,
  row_version: 1,
};

describe('by-law version contract', () => {
  it('reads a version into camelCase, with null for what it does not state', () => {
    expect(bylawVersionSchema.parse(wire)).toEqual({
      id: wire.id,
      versionNumber: 2,
      status: 'APPROVED',
      effectiveFrom: '01-01-2027',
      effectiveTo: null,
      parameters: {
        entranceFee: { amount: '500', currency: 'KES' },
        exitNoticeDays: 60,
        dormancyMonths: 12,
        allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
        minimumShareCapital: null,
        shareBuildupMonths: null,
        dividendBasis: null,
        dividendEligibility: null,
        dividendDeductsShareArrears: null,
        dividendDefaultPayoutRoute: null,
        paymentAllocationPriority: null,
        excessMoneyRoute: null,
        chequeBounceFee: null,
        minimumMonthlyDeposit: null,
        depositInterestBasis: null,
        depositInterestSource: null,
        depositInterestRoute: null,
        withdrawalNoticeAbove: null,
        withdrawalNoticeDays: null,
        loanDepositMultiple: null,
        loanMinimumNetPayPercent: null,
        loanMinimumMembershipMonths: null,
        loanMinimumShareCapital: null,
      },
      legalLimitBreaches: [],
      proposedBy: wire.proposed_by,
      proposedAt: wire.proposed_at,
      decidedBy: wire.decided_by,
      decidedAt: wire.decided_at,
      decisionReason: null,
      rowVersion: 1,
    });
  });

  it('reads the stated by-laws about deposits and savings', () => {
    const parameters = {
      ...wire.parameters,
      minimum_monthly_deposit: { amount: '2000', currency: 'KES' },
      deposit_interest_basis: 'YEAR_END_BALANCE',
      deposit_interest_source: 'EXPENSE',
      deposit_interest_default_route: 'DEPOSITS',
      withdrawal_notice_above: { amount: '200000', currency: 'KES' },
      withdrawal_notice_days: 7,
    };
    expect(bylawVersionSchema.parse({ ...wire, parameters }).parameters).toMatchObject({
      minimumMonthlyDeposit: { amount: '2000', currency: 'KES' },
      depositInterestBasis: 'YEAR_END_BALANCE',
      depositInterestSource: 'EXPENSE',
      depositInterestRoute: 'DEPOSITS',
      withdrawalNoticeAbove: { amount: '200000', currency: 'KES' },
      withdrawalNoticeDays: 7,
    });
  });

  it('reads the stated by-laws about loans', () => {
    const parameters = {
      ...wire.parameters,
      loan_deposit_multiple: '3',
      loan_minimum_net_pay_percent: '33.33',
      loan_minimum_membership_months: 6,
      loan_minimum_share_capital: { amount: '20000', currency: 'KES' },
    };
    expect(bylawVersionSchema.parse({ ...wire, parameters }).parameters).toMatchObject({
      loanDepositMultiple: '3',
      loanMinimumNetPayPercent: '33.33',
      loanMinimumMembershipMonths: 6,
      loanMinimumShareCapital: { amount: '20000', currency: 'KES' },
    });
  });

  it('reads the stated by-laws about shares and dividends, false and zero included', () => {
    const parameters = {
      ...wire.parameters,
      minimum_share_capital: { amount: '20000', currency: 'KES' },
      share_buildup_months: 0,
      dividend_basis: 'WEIGHTED_AVERAGE',
      dividend_eligibility: 'HELD_DURING_YEAR',
      dividend_deducts_share_arrears: false,
      dividend_default_payout_route: 'REINVEST',
    };
    expect(bylawVersionSchema.parse({ ...wire, parameters }).parameters).toMatchObject({
      minimumShareCapital: { amount: '20000', currency: 'KES' },
      shareBuildupMonths: 0,
      dividendBasis: 'WEIGHTED_AVERAGE',
      dividendEligibility: 'HELD_DURING_YEAR',
      dividendDeductsShareArrears: false,
      dividendDefaultPayoutRoute: 'REINVEST',
    });
  });

  it('reads the stated by-laws about payments, in the order they state', () => {
    const parameters = {
      ...wire.parameters,
      payment_allocation_priority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
      excess_money_route: 'SAVINGS',
      cheque_bounce_fee: { amount: '0', currency: 'KES' },
    };
    expect(bylawVersionSchema.parse({ ...wire, parameters }).parameters).toMatchObject({
      paymentAllocationPriority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
      excessMoneyRoute: 'SAVINGS',
      chequeBounceFee: { amount: '0', currency: 'KES' },
    });
  });

  it.each([
    ['a fee written as a number', { entrance_fee: { amount: 500, currency: 'KES' } }],
    ['a signed fee', { entrance_fee: { amount: '-5', currency: 'KES' } }],
    ['an unknown member type', { allowed_member_types: ['ROBOT'] }],
    ['no member type', { allowed_member_types: [] }],
    ['a fraction of a day', { exit_notice_days: 1.5 }],
    ['a missing value', { dormancy_months: undefined }],
  ])('refuses %s', (_case, change) => {
    const parameters = { ...wire.parameters, ...change };
    expect(bylawVersionSchema.safeParse({ ...wire, parameters }).success).toBe(false);
  });

  it('reads the values the law overrides', () => {
    const breach = {
      parameter: 'exit_notice_days',
      stated: 60,
      legal_limit: 45,
      limit_kind: 'MAXIMUM',
    };
    expect(
      bylawVersionSchema.parse({ ...wire, legal_limit_breaches: [breach] }).legalLimitBreaches,
    ).toEqual([
      { parameter: 'exit_notice_days', stated: 60, legalLimit: 45, limitKind: 'MAXIMUM' },
    ]);
  });

  it('refuses a status it does not know', () => {
    expect(bylawVersionSchema.safeParse({ ...wire, status: 'DRAFT' }).success).toBe(false);
  });
});
