import { describe, expect, it } from 'vitest';
import type { LoanOffer } from '../products/loan-product-contract';
import { lateLoanFixture, loanFixture } from '../loans/loan-fixtures';
import {
  carriedItems,
  changeChoices,
  changeFormPath,
  changeKindOf,
  changeNote,
  paymentChanges,
  toCover,
} from './change-rules';

const line = (number: number, dueOn: string, total: string) => ({
  ...{ number, dueOn, principal: '0.00', interest: '0.00', fees: '0.00', total },
  ...{ periodFrom: dueOn, balance: '0.00' },
});
const offer = {
  annualRate: '12',
  quote: {
    currencyCode: 'KES',
    schedule: [
      line(1, '05-10-2026', '3200.00'),
      line(2, '05-11-2026', '3200.00'),
      line(3, '05-12-2026', '3199.40'),
    ],
  },
} as unknown as LoanOffer;

/** Money holds a space that never breaks. */
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('what a member can ask for', () => {
  it('offers every change on a loan that is paid on time', () => {
    expect(changeChoices(loanFixture()).map(({ value }) => value)).toEqual([
      'TOP_UP',
      'REFINANCE',
      'RESCHEDULE',
      'RESTRUCTURE',
    ]);
  });

  it('never pays a late loan off with another loan', () => {
    expect(changeChoices(lateLoanFixture()).map(({ value }) => value)).toEqual([
      'RESCHEDULE',
      'RESTRUCTURE',
    ]);
  });

  it('takes a kind from the address only when it is a change', () => {
    expect(changeKindOf('RESTRUCTURE')).toBe('RESTRUCTURE');
    expect(changeKindOf('NEW')).toBeNull();
    expect(changeKindOf('anything')).toBeNull();
    expect(changeKindOf(null)).toBeNull();
    expect(changeFormPath('a', 'TOP_UP')).toBe('/loans/applications/new?loan=a&kind=TOP_UP');
  });
});

describe('what a change has to cover', () => {
  const late = lateLoanFixture();

  it('is what is left of the loan for other dates, and what is overdue too for smaller payments', () => {
    expect(toCover('RESCHEDULE', late)).toBe('63299.15');
    expect(Number(toCover('RESTRUCTURE', late))).toBeCloseTo(63299.15 + 1784.6 + 520, 6);
    expect(toCover('TOP_UP', late)).toBe('65645.371359');
  });

  it('is said in whole cents', () => {
    expect(changeNote('TOP_UP', late)).toContain('65,645.37');
    expect(changeNote('RESTRUCTURE', late)).toContain('ask for a little more');
    expect(changeNote('RESCHEDULE', late)).toContain('Interest already owed stays owed');
  });
});

describe('the new payments beside those of now', () => {
  it('compares what is left, each payment and the last one', () => {
    const rows = paymentChanges(loanFixture(), offer);
    expect(rows.map(({ before, after }) => [before, after].map(plain))).toEqual([
      ['18', '3'],
      ['KES 5,642.00', 'KES 3,200.00'],
      ['5 Oct 2026', '5 Oct 2026'],
      ['5 Apr 2028', '5 Dec 2026'],
      ['12%', '12%'],
    ]);
  });

  it('says that the next payment of a late loan is overdue', () => {
    const next = paymentChanges(lateLoanFixture(), offer).find(
      ({ label }) => label === 'Next payment',
    );
    expect(next?.before).toBe('Overdue');
  });

  it('names what joins the loan only when something does', () => {
    expect(carriedItems('RESTRUCTURE', lateLoanFixture())).toHaveLength(3);
    expect(carriedItems('RESTRUCTURE', loanFixture())).toHaveLength(2);
    expect(carriedItems('RESCHEDULE', lateLoanFixture())).toHaveLength(2);
  });
});
