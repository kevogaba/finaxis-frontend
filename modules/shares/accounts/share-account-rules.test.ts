import { describe, expect, it } from 'vitest';
import type { ShareAccount } from './share-account-contract';
import { holdings, inOut, movementReference, payoutText } from './share-account-rules';

const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ');
const account = (paidAmount: string, more: Partial<ShareAccount> = {}) =>
  ({ paidAmount, currencyCode: 'KES', shareClass: 'COMPULSORY', ...more }) as ShareAccount;
const least = { minimumShareCapital: { amount: '20000', currency: 'KES' } };
const values = (rows: { value: string }[]) => rows.map(({ value }) => plain(value));

describe('movementReference', () => {
  it("shows a receipt number and another system's reference, never the platform's own", () => {
    const shown = (sourceReference: string) => movementReference({ sourceReference });
    expect(shown('officer:RCT-000131')).toBe('RCT-000131');
    expect(shown('MPESA-QX71')).toBe('MPESA-QX71');
    expect(shown('transfer:5b300000-0000-4000-8000-000000000001')).toBeNull();
    expect(shown('dividend-arrears:5b300000')).toBeNull();
  });
});

describe('inOut', () => {
  it('puts a signed amount in its own column', () => {
    const paid = inOut('500.00', 'KES');
    expect([plain(paid.in), paid.out]).toEqual(['KES 500.00', null]);
    const left = inOut('-20000.00', 'KES');
    expect([left.in, plain(left.out)]).toEqual([null, 'KES 20,000.00']);
  });
});

describe('payoutText', () => {
  it("names the member's own choice, or what the by-laws say", () => {
    expect(payoutText('REINVEST', null)).not.toMatch(/by-laws/);
    expect(payoutText(null, null)).toBe('As the by-laws say');
    expect(payoutText(null, { dividendDefaultPayoutRoute: 'SAVINGS' })).toMatch(
      /^As the by-laws say \([a-z]/,
    );
    // By-laws that name no route keep the money payable.
    expect(payoutText(null, { dividendDefaultPayoutRoute: null })).toBe(
      payoutText(null, { dividendDefaultPayoutRoute: 'PAYABLE' }),
    );
  });
});

describe('holdings', () => {
  it('counts only compulsory shares towards the least to hold', () => {
    const accounts = [account('15000.00'), account('9000.00', { shareClass: 'VOLUNTARY' })];
    expect(values(holdings(accounts, true, least))).toEqual([
      'KES 24,000.00',
      'KES 20,000.00 (KES 5,000.00 to go)',
    ]);
    expect(values(holdings([account('20000.00')], true, least))[1]).toBe('KES 20,000.00 (reached)');
  });

  it('leaves out the least when the by-laws are not known', () => {
    expect(values(holdings([account('100.00')], true, null))).toEqual(['KES 100.00']);
  });

  it('adds nothing up when an account may be missing or currencies differ', () => {
    expect(holdings([account('100.00')], false, least)).toEqual([]);
    expect(holdings([], true, least)).toEqual([]);
    expect(
      holdings([account('100.00'), account('1.00', { currencyCode: 'USD' })], true, least),
    ).toEqual([]);
  });
});
