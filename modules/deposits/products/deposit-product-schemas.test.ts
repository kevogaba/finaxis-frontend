import { describe, expect, it } from 'vitest';
import type { ProductType } from './deposit-product-contract';
import { rulesFixture, SAVINGS } from './deposit-product-fixtures';
import {
  productFormSchema,
  rulesBody,
  rulesDefaults,
  rulesFormSchema,
  type RulesFormValues,
} from './deposit-product-schemas';

const SET = '60000000-0000-4000-8000-000000000021';
const values = (over: Partial<RulesFormValues> = {}): RulesFormValues => ({
  ...rulesDefaults(null, []),
  effectiveFrom: '2027-01-01',
  mappingSetId: SET,
  interestPayment: 'MONTHLY',
  tiers: [{ from: '0', rate: '3' }],
  dormancyMonths: '12',
  ...over,
});
const problems = (type: ProductType, over: Partial<RulesFormValues> = {}, currency = 'KES') => {
  const result = rulesFormSchema(type, currency).safeParse(values(over));
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]),
  );
};

describe('productFormSchema', () => {
  it('asks only savings for their kind', () => {
    const typed = { name: ' Holiday ', code: 'holiday', productType: '' };
    expect(productFormSchema('bosa').parse(typed)).toEqual({
      name: 'Holiday',
      code: 'HOLIDAY',
      productType: 'MEMBER_DEPOSIT',
    });
    expect(productFormSchema('savings').safeParse(typed).success).toBe(false);
    expect(productFormSchema('savings').safeParse({ ...typed, code: '1A' }).success).toBe(false);
  });
});

describe('rulesFormSchema', () => {
  it('takes complete rules of every kind', () => {
    const term = { interestPayment: '', dormancyMonths: '', earlyInterestPercent: '50' };
    expect(problems('ORDINARY')).toEqual({});
    expect(problems('MEMBER_DEPOSIT', { interestPayment: '', tiers: [] })).toEqual({});
    expect(problems('FIXED', { ...term, termMonthsMin: '3', termMonthsMax: '24' })).toEqual({});
    expect(problems('CALL', { ...term, callNoticeDays: '7' })).toEqual({});
    expect(problems('ORDINARY', { interestPayment: 'NONE', tiers: [] })).toEqual({});
  });

  it('names every field that is missing', () => {
    expect(
      Object.keys(
        problems('ORDINARY', {
          effectiveFrom: '',
          mappingSetId: '',
          interestPayment: '',
          tiers: [{ from: '0', rate: '' }],
          dormancyMonths: '',
        }),
      ).sort(),
    ).toEqual([
      'dormancyMonths',
      'effectiveFrom',
      'interestPayment',
      'mappingSetId',
      'tiers.0.rate',
    ]);
  });

  it('wants each step above the one before, and to know what a higher rate is for', () => {
    const tiers = [
      { from: '0', rate: '2' },
      { from: '50000', rate: '4' },
      { from: '50000', rate: '101' },
    ];
    expect(problems('ORDINARY', { tiers })).toEqual({
      tierMethod: 'Choose what a higher rate applies to.',
      'tiers.2.from': 'Enter more than the step before it.',
      'tiers.2.rate': 'Enter a percentage from 0 to 100.',
    });
    expect(
      problems('ORDINARY', {
        tierMethod: 'SLICE',
        tiers: [
          { from: '0', rate: '2' },
          { from: '0', rate: '3' },
        ],
      }),
    ).toEqual({ 'tiers.1.from': 'Enter more than the step before it.' });
  });

  it('holds amounts to the decimals of the currency', () => {
    expect(problems('ORDINARY', { minimumBalance: '1.005' }).minimumBalance).toMatch(/2 decimals/);
    expect(problems('ORDINARY', { minimumBalance: '1.5' }, 'UGX').minimumBalance).toMatch(
      /no decimals/,
    );
  });

  it('holds a term together', () => {
    const term = { interestPayment: '', dormancyMonths: '', earlyInterestPercent: '50.125' };
    expect(problems('FIXED', { ...term, termMonthsMin: '12', termMonthsMax: '6' })).toEqual({
      earlyInterestPercent: 'Use at most 2 decimals.',
      termMonthsMax: 'The longest is at least the shortest.',
    });
  });

  it('wants both months of holiday savings or neither', () => {
    expect(problems('HOLIDAY', { withdrawalsFrom: '11' })).toHaveProperty('withdrawalsTo');
    expect(problems('HOLIDAY', { withdrawalsTo: '12' })).toHaveProperty('withdrawalsFrom');
    expect(problems('HOLIDAY')).toEqual({});
  });
});

describe('rulesBody', () => {
  it('leaves out what the kind does not have, and a charge of nothing', () => {
    expect(
      rulesBody(values({ withdrawalCharge: '0', monthlyCharge: '' }), 'ORDINARY', 'KES'),
    ).toEqual({
      effective_from: '01-01-2027',
      day_count: 'ACTUAL_365',
      minimum_interest_balance: '0',
      mapping_set_id: SET,
      interest_payment: 'MONTHLY',
      rate_tiers: [{ from: '0', rate: '3' }],
      tier_method: 'WHOLE',
      minimum_balance: '0',
      dormancy_months: 12,
    });
    expect(rulesBody(values({ withdrawalCharge: '30' }), 'ORDINARY', 'KES')).toMatchObject({
      charges: { withdrawal: '30' },
    });
  });

  it('sends nothing of savings for member deposits', () => {
    expect(Object.keys(rulesBody(values(), 'MEMBER_DEPOSIT', 'KES'))).toEqual([
      'effective_from',
      'day_count',
      'minimum_interest_balance',
      'mapping_set_id',
    ]);
  });

  it('pays a term at its end, whatever an earlier choice left behind', () => {
    const body = rulesBody(
      values({
        termMonthsMin: '3',
        termMonthsMax: '6',
        earlyInterestPercent: '40',
        monthlyCharge: '5',
      }),
      'FIXED',
      'KES',
    );
    expect(body).toMatchObject({ interest_payment: 'AT_MATURITY', term_months_max: 6 });
    expect(body).not.toHaveProperty('charges');
    expect(body).not.toHaveProperty('dormancy_months');
  });

  it('sends no rate when no interest is paid', () => {
    const body = rulesBody(values({ interestPayment: 'NONE' }), 'ORDINARY', 'KES');
    expect(body).toMatchObject({ rate_tiers: [] });
    expect(body).not.toHaveProperty('tier_method');
  });
});

describe('rulesDefaults', () => {
  it('copies the approved rules without their start, and drops a set no longer offered', () => {
    const approved = rulesFixture({ mappingSetId: SET });
    expect(rulesDefaults(approved, [SET])).toMatchObject({
      effectiveFrom: '',
      mappingSetId: SET,
      tiers: [
        { from: '0', rate: '2' },
        { from: '50000', rate: '4' },
      ],
      withdrawalCharge: '30',
      monthlyCharge: '',
      withdrawalLimitCount: String(SAVINGS.withdrawalLimitCount),
    });
    expect(rulesDefaults(approved, []).mappingSetId).toBe('');
  });

  it('starts the first rules with one empty rate', () => {
    expect(rulesDefaults(null, []).tiers).toEqual([{ from: '0', rate: '' }]);
  });
});
