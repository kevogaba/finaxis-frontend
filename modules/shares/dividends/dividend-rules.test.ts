import { describe, expect, it } from 'vitest';
import type { Dividend, DividendTotals } from './dividend-contract';
import {
  anythingPaid,
  approvalEffect,
  dividendActs,
  isWorking,
  paidAs,
  payOutEffect,
  readiness,
} from './dividend-rules';

const ME = 'user-me';
const OTHER = 'user-other';
const PREPARE = ['dividend.view', 'dividend.prepare'];
const APPROVE = ['dividend.view', 'dividend.approve', 'journal.view', 'journal.reverse'];
const caller = (...codes: string[]) => ({
  userId: ME,
  holder: { permissions: codes, tenantPermissions: codes },
});

const SOURCE = {
  yearEndDate: '31-12-2025',
  agmDate: '28-08-2026',
  currencyCode: 'KES',
  amount: '10000.00',
  residue: '1000.00',
};
const DRAFT: Dividend = {
  id: 'd-1',
  appropriationId: 'a-1',
  status: 'DRAFT',
  basis: 'YEAR_END_BALANCE',
  eligibility: 'HOLDER_AT_YEAR_END',
  rates: [],
  computing: false,
  totalDeclared: '9000.00',
  source: SOURCE,
  evidenceAttached: true,
  regulatorReference: null,
  submittedBy: null,
  submittedAt: null,
  returnReason: null,
  approvedBy: null,
  approvedAt: null,
  selfApproved: false,
  reversedBy: null,
  reversedAt: null,
  reversalReason: null,
  createdBy: OTHER,
  createdAt: '2026-09-07T08:00:00Z',
};
const PENDING: Dividend = { ...DRAFT, status: 'PENDING_APPROVAL', submittedBy: OTHER };
const POSTED: Dividend = { ...PENDING, status: 'POSTED', approvedBy: OTHER };

const TOTALS: DividendTotals = {
  currencyCode: 'KES',
  gross: { accounts: 4, amount: '9000.00' },
  taxPercent: '5.0000',
  tax: '450.00',
  afterTax: '8550.00',
  deductsShareArrears: null,
  arrearsToShares: null,
  net: null,
  paidOut: [],
  stillOwed: null,
};
const POSTED_TOTALS: DividendTotals = {
  ...TOTALS,
  deductsShareArrears: true,
  arrearsToShares: '500.00',
  net: '8050.00',
  stillOwed: { accounts: 4, amount: '8550.00' },
};
const text = (value: string) => value.replaceAll('\u00a0', ' ');
const done = (dividend: Dividend) =>
  Object.fromEntries(readiness(dividend).map((item) => [item.id, item.done]));

describe('what stands before a submission', () => {
  it('is all settled but the regulator’s reference, which the submission asks for', () => {
    expect(done(DRAFT)).toEqual({ figures: true, fits: true, evidence: true, regulator: null });
  });

  it('waits for the figures while they are worked out', () => {
    const working = { ...DRAFT, computing: true };
    expect(done(working)).toMatchObject({ figures: false, fits: false });
    expect(isWorking(working)).toBe(true);
    expect(isWorking({ ...DRAFT, status: 'APPROVED' })).toBe(true);
    expect(isWorking(POSTED)).toBe(false);
  });

  it('says by how much a dividend is over what was set aside', () => {
    const over = {
      ...DRAFT,
      source: { ...SOURCE, residue: '-250.00' },
    };
    const fits = readiness(over).find(({ id }) => id === 'fits');
    expect(fits?.done).toBe(false);
    expect(text(fits?.detail ?? '')).toBe('It comes to KES 250.00 too much. Lower the rates.');
  });

  it('needs an account that earns something, and allows using all of the amount', () => {
    expect(done({ ...DRAFT, totalDeclared: '0.00' }).figures).toBe(false);
    expect(done({ ...DRAFT, source: { ...SOURCE, residue: '0.00' } }).fits).toBe(true);
  });
});

describe('what a person can do with a dividend', () => {
  it('offers Submit only once nothing is missing', () => {
    const me = caller(...PREPARE);
    expect(dividendActs(DRAFT, null, me, 'on')).toEqual({
      acts: ['submit', 'rates', 'compute', 'cancel'],
    });
    const missing = dividendActs({ ...DRAFT, evidenceAttached: false }, null, me, 'on');
    expect(missing.acts).toEqual(['rates', 'compute', 'cancel']);
    expect(missing.note).toBe('One thing is missing before this can be submitted.');
    expect(dividendActs({ ...DRAFT, computing: true }, null, me, 'on').acts).toEqual([
      'rates',
      'cancel',
    ]);
    expect(dividendActs(DRAFT, null, caller(...APPROVE), 'on').acts).toEqual([]);
  });

  it('lets someone else approve or return it, with its totals seen', () => {
    const checker = caller(...APPROVE);
    expect(dividendActs(PENDING, TOTALS, checker, 'on').acts).toEqual(['approve', 'return']);
    expect(dividendActs(PENDING, null, checker, 'on')).toMatchObject({
      acts: ['return'],
      note: expect.stringContaining('Reload') as string,
    });
    const noTax = { ...TOTALS, taxPercent: null, tax: null, afterTax: null };
    expect(dividendActs(PENDING, noTax, checker, 'on')).toMatchObject({
      acts: ['return'],
      note: expect.stringContaining('regulatory pack') as string,
    });
  });

  it('keeps its makers from approving it while a second person is asked for', () => {
    const mine = { ...PENDING, submittedBy: ME };
    const both = caller(...PREPARE, ...APPROVE);
    expect(dividendActs(mine, TOTALS, both, 'on')).toMatchObject({ acts: ['withdraw'] });
    expect(dividendActs(mine, TOTALS, both, 'off')).toMatchObject({
      acts: ['approve', 'withdraw'],
      note: expect.stringContaining('high-severity') as string,
    });
    // Who declared it may not return it, nor withdraw what somebody else submitted.
    expect(dividendActs({ ...PENDING, createdBy: ME }, TOTALS, both, 'on').acts).toEqual([]);
  });

  it('pays out what is owed, and reverses only while nobody is paid', () => {
    const checker = caller(...APPROVE);
    expect(dividendActs(POSTED, POSTED_TOTALS, checker, 'on').acts).toEqual(['payOut', 'reverse']);
    const partly: DividendTotals = {
      ...POSTED_TOTALS,
      paidOut: [{ route: 'REINVEST', accounts: 1, amount: '95.00' }],
      stillOwed: { accounts: 3, amount: '8455.00' },
    };
    expect(anythingPaid(POSTED_TOTALS)).toBe(false);
    expect(anythingPaid(partly)).toBe(true);
    expect(dividendActs(POSTED, partly, checker, 'on').acts).toEqual(['payOut']);
    expect(
      dividendActs(POSTED, { ...partly, stillOwed: { accounts: 0, amount: '0.00' } }, checker, 'on')
        .acts,
    ).toEqual([]);
  });

  it('never lets whoever approved it reverse it, whatever the setting', () => {
    const mine = { ...POSTED, approvedBy: ME };
    const checker = caller(...APPROVE);
    expect(dividendActs(mine, POSTED_TOTALS, checker, 'off').acts).toEqual(['payOut']);
    const maker = { ...POSTED, createdBy: ME };
    expect(dividendActs(maker, POSTED_TOTALS, checker, 'on').acts).toEqual(['payOut']);
    expect(dividendActs(maker, POSTED_TOTALS, checker, 'off').acts).toEqual(['payOut', 'reverse']);
    const withoutJournals = caller('dividend.view', 'dividend.approve');
    expect(dividendActs(POSTED, POSTED_TOTALS, withoutJournals, 'on').acts).toEqual(['payOut']);
  });
});

describe('the words of a dividend', () => {
  it('says what approving costs', () => {
    expect(text(approvalEffect(TOTALS))).toBe(
      'This posts a dividend of KES 9,000.00 on 4 share accounts. KES 450.00 of it is tax and members get KES 8,550.00. It can be reversed until the first member is paid.',
    );
  });

  it('names unpaid shares only where the by-laws take them from a dividend', () => {
    expect(payOutEffect(true)).toContain('members are behind with');
    expect(payOutEffect(false)).not.toContain('members are behind with');
  });

  it('says how an account was paid', () => {
    expect(paidAs({ status: 'POSTED', payoutRoute: null })).toBe('Not paid yet');
    expect(paidAs({ status: 'ROUTED', payoutRoute: 'PAYABLE' })).toBe(
      'Unpaid shares, the rest owed',
    );
    expect(paidAs({ status: 'ROUTED', payoutRoute: 'REINVEST' })).toBe('More shares');
    expect(paidAs({ status: 'REVERSED', payoutRoute: null })).toBe('Reversed');
  });
});
