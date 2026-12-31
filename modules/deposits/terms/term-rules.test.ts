import { describe, expect, it } from 'vitest';
import { accountFixture } from '../accounts/deposit-account-fixtures';
import { earlyEndingSchema, termSchema } from './term-contract';
import {
  atTheEnd,
  earlyText,
  endingItems,
  endingProblem,
  monthsAfter,
  rateFor,
  termItems,
  termMode,
} from './term-rules';

const TIERS = [
  { from: '0', rate: '7' },
  { from: '500000', rate: '8.5' },
];
const term = termSchema.parse({
  id: '60800000-0000-4000-8000-000000000001',
  savings_account_id: '60100000-0000-4000-8000-000000000004',
  status: 'RUNNING',
  principal: '100000.00',
  currency_code: 'KES',
  rate_percent: '7.000000',
  early_interest_percent: '50.0000',
  term_months: 6,
  call_notice_days: null,
  placed_on: '01-07-2026',
  matures_on: '01-01-2027',
  called_on: null,
  instruction: 'TRANSFER',
  transfer_to_savings_account_id: '60100000-0000-4000-8000-000000000002',
  ended_on: null,
  forfeited_interest: null,
});
const ending = earlyEndingSchema.parse({
  as_of: '04-09-2026',
  currency_code: 'KES',
  principal: '100000.00',
  interest_amount: '1246.58',
  forfeited_amount: '623.29',
  tax_percent: '15.0000',
  withholding_tax_amount: '93.49',
  balance_after: '100529.80',
  interest_behind: false,
});
const values = (items: { label: string; value: string }[]) =>
  Object.fromEntries(
    items.map(({ label, value }) => [label, value.replaceAll(/\s/g, ' ')] as const),
  );

describe('the rate of a new deposit', () => {
  it('is the last tier reached', () => {
    expect(rateFor('499999.99', { rateTiers: TIERS, tierMethod: 'WHOLE' }, '0')).toBe('7');
    expect(rateFor('500000', { rateTiers: TIERS, tierMethod: 'WHOLE' }, '0')).toBe('8.5');
  });
  it('weighs each slice by its size', () => {
    expect(rateFor('1000000', { rateTiers: TIERS, tierMethod: 'SLICE' }, '0')).toBe('7.75');
    // 500,000 at 7 and 250,000 at 8.5.
    expect(rateFor('750000', { rateTiers: TIERS, tierMethod: 'SLICE' }, '0')).toBe('7.5');
    expect(rateFor('600000', { rateTiers: TIERS, tierMethod: 'SLICE' }, '0')).toBe('7.25');
    expect(rateFor('700000', { rateTiers: TIERS, tierMethod: 'SLICE' }, '0')).toBe('7.428571');
  });
  it('is nothing below the least amount that earns', () => {
    expect(rateFor('999.99', { rateTiers: TIERS, tierMethod: 'WHOLE' }, '1000')).toBe('0');
    expect(rateFor('0', { rateTiers: TIERS, tierMethod: 'WHOLE' }, '0')).toBe('0');
    expect(rateFor('0.0000001', { rateTiers: TIERS, tierMethod: 'SLICE' }, '0')).toBe('0');
  });
});

describe('the day a deposit ends', () => {
  it.each([
    ['2026-09-04', 6, '2027-03-04'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2027-08-31', 6, '2028-02-29'],
    ['2026-12-31', 1, '2027-01-31'],
    ['2026-01-31', 24, '2028-01-31'],
  ])('counts %s and %i months to %s', (from, months, to) => {
    expect(monthsAfter(from, months)).toBe(to);
  });
});

describe('what the forms do', () => {
  const account = (
    type: 'FIXED' | 'CALL' | 'ORDINARY',
    status: 'OPEN' | 'FROZEN',
    runs: boolean,
  ) => {
    const base = accountFixture();
    if (!base.savings) throw new Error('The fixture is a savings account.');
    return { productType: type, status, savings: { ...base.savings, termRunning: runs } };
  };
  it('places only on an open account whose deposit isn’t running', () => {
    expect(termMode(account('FIXED', 'OPEN', false), null)).toBe('place');
    expect(termMode(account('FIXED', 'FROZEN', false), null)).toBeNull();
    expect(termMode(account('ORDINARY', 'OPEN', false), null)).toBeNull();
  });
  it('asks a call deposit back once, and changes any that has an end', () => {
    expect(termMode(account('CALL', 'OPEN', true), { endsOn: null })).toBe('call');
    expect(termMode(account('CALL', 'OPEN', true), { endsOn: '11-09-2026' })).toBe('change');
    expect(termMode(account('FIXED', 'FROZEN', true), term)).toBe('change');
  });
  it('offers nothing while the running deposit can’t be read', () => {
    expect(termMode(account('FIXED', 'OPEN', true), null)).toBeNull();
  });
});

describe('a running deposit in words', () => {
  it('names the account the money moves to', () => {
    expect(atTheEnd(term, 'S-1')).toBe('Move everything to S-1');
    expect(atTheEnd(term, null)).toBe('Move everything to another savings account');
  });
  it('says what is lost by ending early', () => {
    expect(earlyText(term)).toContain('50% of the interest');
    expect(earlyText({ earlyInterestPercent: '0.0000' })).toContain('none of the interest');
    expect(earlyText({ earlyInterestPercent: '100' })).toBe(
      'The member keeps all of the money and the interest',
    );
  });
  it('says when a call deposit ends', () => {
    const items = values(
      termItems({ ...term, months: null, noticeDays: 7, endsOn: null, instruction: null }, null),
    );
    expect(items['Ends on']).toBe('7 days after the member asks for it');
    expect(items.For).toBeUndefined();
  });
});

describe('ending early', () => {
  it('shows what the member keeps', () => {
    expect(endingProblem(ending)).toBeNull();
    expect(values(endingItems(ending))).toMatchObject({
      'Lost by ending early': '− KES 623.29',
      'Tax on the rest, 15%': '− KES 93.49',
      'Stays in the account': 'KES 100,529.80',
    });
  });
  it('says why it can’t be done now', () => {
    expect(endingProblem({ ...ending, interestBehind: true })).toMatch(/isn’t worked out yet/);
    const untaxed = { ...ending, taxPercent: null, tax: null, staysInAccount: null };
    expect(endingProblem(untaxed)).toMatch(/what tax to take/);
    expect(endingItems(untaxed).map(({ label }) => label)).not.toContain('Stays in the account');
  });
});
