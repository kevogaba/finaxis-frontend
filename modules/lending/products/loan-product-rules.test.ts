import { describe, expect, it } from 'vitest';
import type { LoanRules } from './loan-product-contract';
import { ID, RULES, versionFixture } from './loan-product-fixtures';
import {
  chargeValue,
  currentRules,
  mostInstalments,
  ruleItems,
  rulesActs,
  waitsForSecurity,
} from './loan-product-rules';

const NAMES = { mappingSet: 'Member loans (LOANS)', policy: 'Standard loans (STANDARD)' };
/** `formatAmount` puts a no-break space after the currency. */
const spaced = (text: string) => text.replaceAll('\u00a0', ' ');
const said = (over: Partial<LoanRules> = {}) =>
  Object.fromEntries(
    ruleItems({ ...RULES, ...over }, 'KES', NAMES).map(({ label, value }) => [
      label,
      spaced(value),
    ]),
  );

describe('ruleItems', () => {
  it('words every rule, each under a label of its own', () => {
    const items = ruleItems(RULES, 'KES', NAMES);
    expect(new Set(items.map(({ label }) => label)).size).toBe(items.length);
    expect(said()).toMatchObject({
      Amount: 'KES 5,000.00 to KES 500,000.00',
      'Interest a year': '12%',
      Instalments: '3 to 36',
      'Due on': 'Day 5 of the month',
      'Time before the first instalment': 'At least 15 days',
      'A payment covers': 'Penalties, then fees, then interest, then the loan itself',
      'Member deposits held': 'Loans up to 3 times the deposits',
      'Shares held': 'At least KES 20,000.00',
      'Counts as a new member': 'For 12 months',
      "The member's own deposits": 'Cover 30% of the loan',
      'Processing fee (PROCESSING)':
        '1% of the loan, at least KES 200.00. Kept back from the payout',
      'Penalty for a late instalment':
        '5% of the late instalment, every month it stays late, after 7 days, at most KES 2,000.00 for an instalment',
      'Before it is decided': 'The loan is appraised, then the employer confirms',
      'Decided by': 'Standard loans (STANDARD)',
    });
  });

  it('leaves out what a product does not ask, and says when there is no penalty', () => {
    const plain = said({
      dueDay: null,
      firstInstalmentDays: 0,
      newMemberMonths: null,
      penalty: null,
      instalmentsMin: 1,
      instalmentsMax: 1,
    });
    expect(plain).not.toHaveProperty('Due on');
    expect(plain).not.toHaveProperty('Counts as a new member');
    expect(plain).toMatchObject({
      Instalments: '1',
      'Time before the first instalment': 'No minimum',
      'Penalty for a late instalment': 'None',
    });
  });

  it('says when instalments start with less than the whole', () => {
    expect(said({ principalGrace: 3, interestGrace: 1 })).toMatchObject({
      'Before the loan itself is paid back': '3 instalments',
      'Before interest is paid': '1 instalment',
    });
  });
});

describe('the short forms', () => {
  it('words a charge owed to an insurer, and the most instalments', () => {
    const charge = {
      basis: 'FLAT',
      value: '750.00',
      minimum: null,
      maximum: null,
      timing: 'CAPITALISED',
      role: 'INSURANCE_PAYABLE',
    } as const;
    expect(spaced(chargeValue(charge, 'KES'))).toBe(
      'KES 750.00. Added to the loan. Paid to an insurer',
    );
    expect(mostInstalments({ ...RULES, frequency: 'FORTNIGHTLY', instalmentsMax: 12 })).toBe(
      '12, every two weeks',
    );
    expect(mostInstalments(RULES)).toBe('36, every month');
  });

  it('warns about what cannot be confirmed yet, never about deposits', () => {
    expect(waitsForSecurity(RULES)).toBe(false);
    expect(waitsForSecurity({ security: [{ kind: 'COLLATERAL', coverPercent: '50' }] })).toBe(true);
  });
});

describe('currentRules', () => {
  it('goes by the version the platform says is in force, although it is superseded', () => {
    const old = versionFixture({ id: 'old', status: 'SUPERSEDED' });
    const next = versionFixture({ id: 'next', effectiveFrom: '01-02-2027' });
    const waiting = versionFixture({ id: 'waiting', status: 'PENDING' });
    expect(currentRules({ inForceId: 'old' }, [waiting, next, old])).toEqual({
      approved: next,
      inForce: old,
      next,
      pending: waiting,
    });
    expect(currentRules({ inForceId: 'next' }, [next, old]).next).toBeNull();
    expect(currentRules({ inForceId: null }, [])).toEqual({
      approved: null,
      inForce: null,
      next: null,
      pending: null,
    });
  });

  it('tells the next to start, although another was approved to follow it', () => {
    const now = versionFixture({ id: 'now', status: 'SUPERSEDED' });
    const before = versionFixture({ id: 'x', status: 'SUPERSEDED', effectiveFrom: '01-01-2020' });
    const next = versionFixture({ id: 'next', status: 'SUPERSEDED', effectiveFrom: '01-12-2030' });
    const last = versionFixture({ id: 'last', effectiveFrom: '01-02-2031' });
    const current = currentRules({ inForceId: 'now' }, [last, next, now, before]);
    expect(current.next?.id).toBe('next');
    expect(current.approved?.id).toBe('last');
  });
});

describe('rulesActs', () => {
  const codes = [
    ...['loan_product.view', 'loan_product.propose', 'loan_product.approve'],
    ...['loan_policy.view', 'account_mapping.view'],
  ];
  const holder = { permissions: codes, tenantPermissions: codes };
  const pending = versionFixture({ status: 'PENDING' });

  it('lets somebody else decide, and the proposer withdraw', () => {
    expect(rulesActs(pending, 'other', holder, 'on').acts).toEqual(['approve', 'reject']);
    expect(rulesActs(pending, ID, holder, 'on').acts).toEqual(['withdraw']);
    expect(rulesActs(pending, ID, holder, 'off').acts).toEqual(['approve', 'withdraw']);
  });

  it('offers nothing once decided, and nothing to a reader', () => {
    expect(rulesActs(versionFixture(), 'other', holder, 'on').acts).toEqual([]);
    const reader = { permissions: ['loan_product.view'], tenantPermissions: ['loan_product.view'] };
    expect(rulesActs(pending, 'other', reader, 'on').acts).toEqual([]);
  });
});
