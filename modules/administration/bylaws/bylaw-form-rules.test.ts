import { describe, expect, it } from 'vitest';
import {
  bylawFormDefaults,
  bylawFormSchema,
  bylawProposalSchema,
  proposalBody,
  type BylawFormValues,
} from './bylaw-form-rules';

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const valid: BylawFormValues = {
  effectiveFrom: '2027-01-01',
  entranceFee: '500',
  exitNoticeDays: '60',
  dormancyMonths: '12',
  allowedMemberTypes: ['INDIVIDUAL'],
  minimumShareCapital: '',
  shareBuildupMonths: '',
  dividendBasis: '',
  dividendEligibility: '',
  dividendDeductsShareArrears: '',
  dividendDefaultPayoutRoute: '',
  paysFirst: '',
  paysSecond: '',
  paysThird: '',
  paysFourth: '',
  excessMoneyRoute: '',
  chequeBounceFee: '',
  minimumMonthlyDeposit: '',
  depositInterestBasis: '',
  depositInterestSource: '',
  depositInterestRoute: '',
  withdrawalNoticeAbove: '',
  withdrawalNoticeDays: '',
  loanDepositMultiple: '',
  loanMinimumNetPayPercent: '',
  loanMinimumMembershipMonths: '',
  loanMinimumShareCapital: '',
};

function issuesOf(change: Partial<BylawFormValues>, currency = 'KES'): string[] {
  const result = bylawFormSchema(currency).safeParse({ ...valid, ...change });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('by-law form', () => {
  it('accepts a whole version', () => {
    expect(issuesOf({})).toEqual([]);
  });

  it.each(['', '-1', '1.', 'abc', '1e3', '0.001', '1'.repeat(18)])(
    'refuses the fee %j',
    (entranceFee) => {
      expect(issuesOf({ entranceFee })).toEqual(['entranceFee']);
    },
  );

  it.each(['0', '500.5', '500.50', '9'.repeat(17)])('accepts the fee %j', (entranceFee) => {
    expect(issuesOf({ entranceFee })).toEqual([]);
  });

  it('takes the decimals of the currency, and no more', () => {
    expect(issuesOf({ entranceFee: '500.5' }, 'UGX')).toEqual(['entranceFee']);
    expect(issuesOf({ entranceFee: '500' }, 'UGX')).toEqual([]);
    // Trailing zeros carry no value, and the platform strips them.
    expect(issuesOf({ entranceFee: '500.00' }, 'UGX')).toEqual([]);
  });

  it.each(['', '-1', '1.5', '366', 'x'])('refuses the notice %j', (exitNoticeDays) => {
    expect(issuesOf({ exitNoticeDays })).toEqual(['exitNoticeDays']);
  });

  it.each(['0', '365'])('accepts the notice %j', (exitNoticeDays) => {
    expect(issuesOf({ exitNoticeDays })).toEqual([]);
  });

  it.each(['', '0', '121'])('refuses the dormancy %j', (dormancyMonths) => {
    expect(issuesOf({ dormancyMonths })).toEqual(['dormancyMonths']);
  });

  it.each(['1', '120'])('accepts the dormancy %j', (dormancyMonths) => {
    expect(issuesOf({ dormancyMonths })).toEqual([]);
  });

  it.each(['', '0', '20000', '20000.50'])('accepts the minimum %j', (minimumShareCapital) => {
    expect(issuesOf({ minimumShareCapital })).toEqual([]);
  });

  it.each(['-1', 'abc', '0.001'])('refuses the minimum %j', (minimumShareCapital) => {
    expect(issuesOf({ minimumShareCapital })).toEqual(['minimumShareCapital']);
  });

  it('names both amounts that have decimals their currency lacks', () => {
    expect(issuesOf({ entranceFee: '1.5', minimumShareCapital: '2.5' }, 'UGX')).toEqual([
      'entranceFee',
      'minimumShareCapital',
    ]);
  });

  it.each(['', '0', '120'])('accepts %j months to pay the minimum', (shareBuildupMonths) => {
    expect(issuesOf({ shareBuildupMonths })).toEqual([]);
  });

  it.each(['121', '1.5', '-1'])('refuses %j months to pay the minimum', (shareBuildupMonths) => {
    expect(issuesOf({ shareBuildupMonths })).toEqual(['shareBuildupMonths']);
  });

  it.each([
    ['none of it', ['', '', '', ''], []],
    ['all of it', ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'], []],
    ['part of it', ['LOAN', '', 'SHARES', ''], ['paysSecond', 'paysFourth']],
    ['one twice', ['LOAN', 'FEE', 'LOAN', 'DEPOSIT'], ['paysThird']],
  ] as const)('takes the whole order or none: %s', (_case, places, issues) => {
    const [paysFirst, paysSecond, paysThird, paysFourth] = places;
    expect(issuesOf({ paysFirst, paysSecond, paysThird, paysFourth })).toEqual(issues);
  });

  it('holds the bounced cheque fee to the rules of an amount', () => {
    expect(issuesOf({ chequeBounceFee: 'abc' })).toEqual(['chequeBounceFee']);
    expect(issuesOf({ chequeBounceFee: '1.5' }, 'UGX')).toEqual(['chequeBounceFee']);
    expect(issuesOf({ chequeBounceFee: '0' })).toEqual([]);
  });

  it.each([
    ['neither half', '', '', []],
    ['both halves', '200000', '7', []],
    ['an amount of zero, which asks for notice of every withdrawal', '0', '1', []],
    ['the amount alone', '200000', '', ['withdrawalNoticeDays']],
    ['the days alone', '', '7', ['withdrawalNoticeAbove']],
    ['no days', '200000', '0', ['withdrawalNoticeDays']],
    ['too many days', '200000', '91', ['withdrawalNoticeDays']],
  ])('takes the notice rule whole: %s', (_case, withdrawalNoticeAbove, days, issues) => {
    expect(issuesOf({ withdrawalNoticeAbove, withdrawalNoticeDays: days })).toEqual(issues);
  });

  it('holds the monthly deposit to the rules of an amount', () => {
    expect(issuesOf({ minimumMonthlyDeposit: 'abc' })).toEqual(['minimumMonthlyDeposit']);
    expect(issuesOf({ minimumMonthlyDeposit: '1.5' }, 'UGX')).toEqual(['minimumMonthlyDeposit']);
  });

  it.each(['0', '0.0', '100.01', '101', '1.1234567', '-1', '3x', '1,5'])(
    'refuses %s as a multiple of the deposits and as a percentage of pay',
    (value) => {
      expect(issuesOf({ loanDepositMultiple: value })).toEqual(['loanDepositMultiple']);
      expect(issuesOf({ loanMinimumNetPayPercent: value })).toEqual(['loanMinimumNetPayPercent']);
    },
  );

  it('takes the rules about loans within their bounds, each alone', () => {
    expect(issuesOf({ loanDepositMultiple: '2.5' })).toEqual([]);
    expect(issuesOf({ loanMinimumNetPayPercent: '100' })).toEqual([]);
    expect(issuesOf({ loanMinimumMembershipMonths: '120' })).toEqual([]);
    expect(issuesOf({ loanMinimumMembershipMonths: '0' })).toEqual(['loanMinimumMembershipMonths']);
    expect(issuesOf({ loanMinimumMembershipMonths: '121' })).toEqual([
      'loanMinimumMembershipMonths',
    ]);
    expect(issuesOf({ loanMinimumShareCapital: '1.5' }, 'UGX')).toEqual([
      'loanMinimumShareCapital',
    ]);
  });

  it('needs a start date and at least one member type', () => {
    expect(issuesOf({ effectiveFrom: '' })).toEqual(['effectiveFrom']);
    expect(issuesOf({ allowedMemberTypes: [] })).toEqual(['allowedMemberTypes']);
  });
});

describe('by-law proposal', () => {
  const sent = { ...valid, allowedMemberTypes: 'GROUP,INDIVIDUAL', currencyCode: 'KES' };

  it('sends every value under its key, with a wire date and whole numbers', () => {
    const parsed = bylawProposalSchema.parse({ ...sent, idempotencyKey: KEY });
    expect(proposalBody(parsed)).toEqual({
      effective_from: '01-01-2027',
      parameters: [
        { parameter_key: 'entrance_fee', value: { amount: '500', currency: 'KES' } },
        { parameter_key: 'exit_notice_days', value: 60 },
        { parameter_key: 'dormancy_months', value: 12 },
        { parameter_key: 'allowed_member_types', value: ['GROUP', 'INDIVIDUAL'] },
      ],
    });
  });

  it('sends each stated by-law about shares, with zero and "no" kept', () => {
    const parsed = bylawProposalSchema.parse({
      ...sent,
      idempotencyKey: KEY,
      minimumShareCapital: ' 0 ',
      shareBuildupMonths: '0',
      dividendBasis: 'YEAR_END_BALANCE',
      dividendEligibility: 'HOLDER_AT_YEAR_END',
      dividendDeductsShareArrears: 'false',
      dividendDefaultPayoutRoute: 'SAVINGS',
    });
    expect(proposalBody(parsed).parameters.slice(4)).toEqual([
      { parameter_key: 'minimum_share_capital', value: { amount: '0', currency: 'KES' } },
      { parameter_key: 'share_buildup_months', value: 0 },
      { parameter_key: 'dividend_basis', value: 'YEAR_END_BALANCE' },
      { parameter_key: 'dividend_eligibility', value: 'HOLDER_AT_YEAR_END' },
      { parameter_key: 'dividend_deducts_share_arrears', value: false },
      { parameter_key: 'dividend_default_payout_route', value: 'SAVINGS' },
    ]);
  });

  it('sends each stated by-law about payments', () => {
    const parsed = bylawProposalSchema.parse({
      ...sent,
      idempotencyKey: KEY,
      paysFirst: 'SHARES',
      paysSecond: 'FEE',
      paysThird: 'LOAN',
      paysFourth: 'DEPOSIT',
      excessMoneyRoute: 'PAYABLE',
      chequeBounceFee: ' 500 ',
    });
    expect(proposalBody(parsed).parameters.slice(4)).toEqual([
      { parameter_key: 'payment_allocation_priority', value: ['SHARES', 'FEE', 'LOAN', 'DEPOSIT'] },
      { parameter_key: 'excess_money_route', value: 'PAYABLE' },
      { parameter_key: 'cheque_bounce_fee', value: { amount: '500', currency: 'KES' } },
    ]);
  });

  it('sends each stated by-law about deposits and savings', () => {
    const parsed = bylawProposalSchema.parse({
      ...sent,
      idempotencyKey: KEY,
      minimumMonthlyDeposit: ' 2000 ',
      depositInterestBasis: 'WEIGHTED_AVERAGE',
      depositInterestSource: 'EXPENSE',
      depositInterestRoute: 'SAVINGS',
      withdrawalNoticeAbove: '200000',
      withdrawalNoticeDays: '7',
    });
    expect(proposalBody(parsed).parameters.slice(4)).toEqual([
      { parameter_key: 'minimum_monthly_deposit', value: { amount: '2000', currency: 'KES' } },
      { parameter_key: 'deposit_interest_basis', value: 'WEIGHTED_AVERAGE' },
      { parameter_key: 'deposit_interest_source', value: 'EXPENSE' },
      { parameter_key: 'deposit_interest_default_route', value: 'SAVINGS' },
      { parameter_key: 'withdrawal_notice_above', value: { amount: '200000', currency: 'KES' } },
      { parameter_key: 'withdrawal_notice_days', value: 7 },
    ]);
  });

  it('sends each stated by-law about loans, the numbers as text so that nothing rounds them', () => {
    const parsed = bylawProposalSchema.parse({
      ...sent,
      idempotencyKey: KEY,
      loanDepositMultiple: ' 3 ',
      loanMinimumNetPayPercent: '33.33',
      loanMinimumMembershipMonths: '6',
      loanMinimumShareCapital: '20000',
    });
    expect(proposalBody(parsed).parameters.slice(4)).toEqual([
      { parameter_key: 'loan_deposit_multiple', value: '3' },
      { parameter_key: 'loan_minimum_net_pay_percent', value: '33.33' },
      { parameter_key: 'loan_minimum_membership_months', value: 6 },
      { parameter_key: 'loan_minimum_share_capital', value: { amount: '20000', currency: 'KES' } },
    ]);
  });

  it.each([
    ['half of the notice rule', { withdrawalNoticeDays: '7' }, 'withdrawalNoticeAbove'],
    ['an order with a kind twice', { paysFirst: 'FEE', paysSecond: 'FEE' }, 'paysSecond'],
    ['an unknown dividend basis', { dividendBasis: 'GUESS' }, 'dividendBasis'],
    ['an unknown member type', { allowedMemberTypes: 'INDIVIDUAL,ROBOT' }, 'allowedMemberTypes'],
    ['a repeated member type', { allowedMemberTypes: 'GROUP,GROUP' }, 'allowedMemberTypes'],
    ['no member type', { allowedMemberTypes: '' }, 'allowedMemberTypes'],
    ['a currency that is not a code', { currencyCode: 'kes' }, 'currencyCode'],
    ['a fee past the minor units', { entranceFee: '1.001' }, 'entranceFee'],
  ])('refuses %s', (_case, change, field) => {
    const result = bylawProposalSchema.safeParse({ ...sent, idempotencyKey: KEY, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });
});

describe('by-law form defaults', () => {
  it('starts from the approved version, without its start date', () => {
    expect(
      bylawFormDefaults({
        entranceFee: { amount: '500', currency: 'KES' },
        exitNoticeDays: 60,
        dormancyMonths: 12,
        allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
        minimumShareCapital: { amount: '20000', currency: 'KES' },
        shareBuildupMonths: 0,
        dividendBasis: 'WEIGHTED_AVERAGE',
        dividendEligibility: null,
        dividendDeductsShareArrears: false,
        dividendDefaultPayoutRoute: null,
        paymentAllocationPriority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
        excessMoneyRoute: 'SAVINGS',
        chequeBounceFee: { amount: '750', currency: 'KES' },
        minimumMonthlyDeposit: { amount: '2000', currency: 'KES' },
        depositInterestBasis: 'YEAR_END_BALANCE',
        depositInterestSource: 'SURPLUS',
        depositInterestRoute: null,
        withdrawalNoticeAbove: { amount: '200000', currency: 'KES' },
        withdrawalNoticeDays: 7,
        loanDepositMultiple: '3',
        loanMinimumNetPayPercent: null,
        loanMinimumMembershipMonths: 6,
        loanMinimumShareCapital: { amount: '20000', currency: 'KES' },
      }),
    ).toEqual({
      effectiveFrom: '',
      entranceFee: '500',
      exitNoticeDays: '60',
      dormancyMonths: '12',
      allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
      minimumShareCapital: '20000',
      shareBuildupMonths: '0',
      dividendBasis: 'WEIGHTED_AVERAGE',
      dividendEligibility: '',
      dividendDeductsShareArrears: 'false',
      dividendDefaultPayoutRoute: '',
      paysFirst: 'LOAN',
      paysSecond: 'FEE',
      paysThird: 'SHARES',
      paysFourth: 'DEPOSIT',
      excessMoneyRoute: 'SAVINGS',
      chequeBounceFee: '750',
      minimumMonthlyDeposit: '2000',
      depositInterestBasis: 'YEAR_END_BALANCE',
      depositInterestSource: 'SURPLUS',
      depositInterestRoute: '',
      withdrawalNoticeAbove: '200000',
      withdrawalNoticeDays: '7',
      loanDepositMultiple: '3',
      loanMinimumNetPayPercent: '',
      loanMinimumMembershipMonths: '6',
      loanMinimumShareCapital: '20000',
    });
  });

  it('starts empty when no version is approved: a by-law value is never guessed', () => {
    expect(bylawFormDefaults(null)).toEqual({
      effectiveFrom: '',
      entranceFee: '',
      exitNoticeDays: '',
      dormancyMonths: '',
      allowedMemberTypes: [],
      minimumShareCapital: '',
      shareBuildupMonths: '',
      dividendBasis: '',
      dividendEligibility: '',
      dividendDeductsShareArrears: '',
      dividendDefaultPayoutRoute: '',
      paysFirst: '',
      paysSecond: '',
      paysThird: '',
      paysFourth: '',
      excessMoneyRoute: '',
      chequeBounceFee: '',
      minimumMonthlyDeposit: '',
      depositInterestBasis: '',
      depositInterestSource: '',
      depositInterestRoute: '',
      withdrawalNoticeAbove: '',
      withdrawalNoticeDays: '',
      loanDepositMultiple: '',
      loanMinimumNetPayPercent: '',
      loanMinimumMembershipMonths: '',
      loanMinimumShareCapital: '',
    });
  });
});
