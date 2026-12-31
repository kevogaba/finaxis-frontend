import { describe, expect, it } from 'vitest';
import {
  detailsBody,
  detailsFormSchema,
  monthlyAmountSchema,
  openAccountBody,
  openAccountSchema,
  type DetailsFormValues,
  type OpenAccountValues,
} from './deposit-account-schemas';

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const PRODUCT = '60000000-0000-4000-8000-000000000002';
const details = (more: Partial<DetailsFormValues> = {}): DetailsFormValues => ({
  name: '',
  childName: '',
  childBornOn: '',
  targetAmount: '',
  targetOn: '',
  ...more,
});
const values = (more: Partial<OpenAccountValues> = {}): OpenAccountValues => ({
  productId: PRODUCT,
  ...details(),
  monthlyAmount: '',
  interestRoute: '',
  ...more,
});
const KES = { currencyCode: 'KES', today: '2026-09-07' };
const wrong = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map(({ path }) => path.join('.')) ?? [];

describe('openAccountSchema', () => {
  it('asks what to open before anything else', () => {
    expect(wrong(openAccountSchema(null).safeParse(values({ productId: '' })))).toEqual([
      'productId',
    ]);
  });

  it('holds a monthly amount to the currency and to the by-laws, and takes none', () => {
    const schema = openAccountSchema({ ...KES, type: 'MEMBER_DEPOSIT', least: '2000' });
    for (const monthlyAmount of ['', '2000', '2000.50', '2000.500']) {
      expect(wrong(schema.safeParse(values({ monthlyAmount })))).toEqual([]);
    }
    for (const monthlyAmount of ['1999.99', '2000.505', '-1', '1,000', 'x']) {
      expect(wrong(schema.safeParse(values({ monthlyAmount })))).toEqual(['monthlyAmount']);
    }
  });

  it('ignores what was typed for a product that is no longer chosen', () => {
    const typed = values({ childName: 'Amani', targetAmount: 'x', monthlyAmount: 'x' });
    expect(wrong(openAccountSchema({ ...KES, type: 'ORDINARY' }).safeParse(typed))).toEqual([]);
    expect(openAccountBody(typed, MEMBER, 'ORDINARY')).toEqual({
      member_id: MEMBER,
      savings_product_id: PRODUCT,
      details: { name: null, child: null, target: null },
    });
  });
});

describe('detailsFormSchema', () => {
  it('needs a child already born for a child’s savings', () => {
    const schema = detailsFormSchema({ ...KES, type: 'CHILDREN' });
    expect(wrong(schema.safeParse(details()))).toEqual(['childName', 'childBornOn']);
    const born = (childBornOn: string) => details({ childName: 'Amani', childBornOn });
    expect(wrong(schema.safeParse(born('2026-09-08')))).toEqual(['childBornOn']);
    expect(wrong(schema.safeParse(born('2026-09-07')))).toEqual([]);
  });

  it('takes a goal whole, in the future, or none', () => {
    const schema = detailsFormSchema({ ...KES, type: 'TARGET' });
    const goal = (targetAmount: string, targetOn: string) =>
      wrong(schema.safeParse(details({ targetAmount, targetOn })));
    expect(goal('', '')).toEqual([]);
    expect(goal('60000', '2027-01-04')).toEqual([]);
    expect(goal('60000', '')).toEqual(['targetOn']);
    expect(goal('', '2027-01-04')).toEqual(['targetAmount']);
    expect(goal('0', '2027-01-04')).toEqual(['targetAmount']);
    expect(goal('60000', '2026-09-07')).toEqual(['targetOn']);
  });
});

describe('monthlyAmountSchema', () => {
  it('takes nothing a month where the by-laws ask for nothing', () => {
    const from = '2026-09-01';
    expect(wrong(monthlyAmountSchema(KES).safeParse({ amount: '0', from }))).toEqual([]);
    const least = monthlyAmountSchema({ ...KES, least: '2000' });
    expect(wrong(least.safeParse({ amount: '0', from: '' }))).toEqual(['from', 'amount']);
  });
});

describe('what the platform is told', () => {
  it('is only what the kind of account has', () => {
    const typed = details({
      name: 'School fees',
      childName: 'Amani',
      childBornOn: '2019-04-12',
      targetAmount: '60000',
      targetOn: '2027-01-04',
    });
    expect(detailsBody(typed, 'CHILDREN')).toEqual({
      name: 'School fees',
      child: { name: 'Amani', born_on: '12-04-2019' },
      target: null,
    });
    expect(detailsBody(typed, 'TARGET')).toEqual({
      name: 'School fees',
      child: null,
      target: { amount: '60000', target_on: '04-01-2027' },
    });
    expect(
      openAccountBody(values({ monthlyAmount: '2500', name: 'x' }), MEMBER, 'MEMBER_DEPOSIT'),
    ).toEqual({
      member_id: MEMBER,
      bosa_product_id: PRODUCT,
      monthly_amount: '2500',
      interest_route: null,
    });
  });
});
