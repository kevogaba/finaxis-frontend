import { describe, expect, it } from 'vitest';
import {
  afterPayment,
  afterReversal,
  isReversibleBy,
  paymentAt,
  reversesPaymentsOf,
  sharePaymentPath,
} from './payment-rules';
import { sharePaymentSchema } from './payment-schemas';

const HERE = '10000000-0000-4000-8000-000000000001';
const THERE = '10000000-0000-4000-8000-000000000002';
/** Holds these codes for the whole institution. */
const holding = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const teller = holding('member.view', 'share_account.view', 'share_movement.post');
const spaces = (text: string) => text.replaceAll('\u00a0', ' ');

describe('paymentAt', () => {
  it('asks for the branch the account is kept at', () => {
    expect(paymentAt(teller, HERE, HERE)).toBe('ready');
    expect(paymentAt(teller, THERE, HERE)).toBe('select-branch');
    expect(paymentAt(teller, null, HERE)).toBe('select-branch');
  });

  it('counts a branch grant only at its branch', () => {
    const branchTeller = {
      permissions: [],
      branchPermissions: Object.fromEntries(teller.permissions.map((code) => [code, [HERE]])),
    };
    expect(paymentAt(branchTeller, HERE, HERE)).toBe('ready');
    expect(paymentAt(branchTeller, HERE, THERE)).toBe('none');
  });

  it('needs the member, whom the form names', () => {
    expect(paymentAt(holding('share_account.view', 'share_movement.post'), HERE, HERE)).toBe(
      'none',
    );
  });
});

describe('reversing a payment', () => {
  const account = { status: 'OPEN', branchId: HERE } as const;
  const codes = ['share_account.view', 'share_movement.reverse', 'journal.reverse', 'journal.view'];
  const officer = holding(...codes);

  it('needs both permissions, at the branch of an open account', () => {
    expect(reversesPaymentsOf(officer, account, HERE)).toBe(true);
    expect(reversesPaymentsOf(officer, account, THERE)).toBe(false);
    expect(reversesPaymentsOf(officer, account, null)).toBe(false);
    expect(reversesPaymentsOf(officer, { ...account, status: 'CLOSED' }, HERE)).toBe(false);
    expect(
      reversesPaymentsOf(
        { ...officer, tenantPermissions: codes.filter((code) => code !== 'journal.reverse') },
        account,
        HERE,
      ),
    ).toBe(false);
  });

  it('is for a payment, once, and never for whoever recorded it', () => {
    const payment = { type: 'CONTRIBUTION', reversedByMovementId: null, createdBy: 'a' } as const;
    expect(isReversibleBy(payment, 'b')).toBe(true);
    expect(isReversibleBy(payment, 'a')).toBe(false);
    expect(isReversibleBy({ ...payment, reversedByMovementId: 'x' }, 'b')).toBe(false);
    expect(isReversibleBy({ ...payment, type: 'TRANSFER_IN' }, 'b')).toBe(false);
  });

  it('says what the account goes back to', () => {
    expect(spaces(afterReversal('24000.00', { amount: '500.00', currencyCode: 'KES' }))).toBe(
      'KES 23,500.00',
    );
  });
});

describe('afterPayment', () => {
  const option = { paid: '1250.00', currencyCode: 'KES', price: '100.00' };
  const values = (amount: string, from: Parameters<typeof afterPayment>[0] = option) =>
    afterPayment(from, amount)?.map(({ value }) => spaces(value));

  it('counts whole shares and what goes towards the next', () => {
    expect(values('1000')).toEqual(['KES 2,250.00', '22', 'KES 50.00']);
  });

  it('counts no shares where the price is unknown', () => {
    expect(values('1000', { paid: '0', currencyCode: 'KES' })).toEqual(['KES 1,000.00']);
  });

  it('says nothing where the member may have an account out of sight', () => {
    expect(values('1000', { ...option, paid: null })).toBeUndefined();
  });

  it('waits for an amount', () => {
    expect(values('')).toBeUndefined();
    expect(values('ten')).toBeUndefined();
    expect(values('0')).toBeUndefined();
  });
});

describe('sharePaymentSchema', () => {
  it.each(['RCT 14', '-14', 'RCT#14', ''])('refuses the receipt number %j', (receiptNumber) => {
    expect(sharePaymentSchema.shape.receiptNumber.safeParse(receiptNumber).success).toBe(false);
  });

  it('takes the usual ones', () => {
    expect(sharePaymentSchema.shape.receiptNumber.parse(' RCT/2026-0014 ')).toBe('RCT/2026-0014');
  });
});

it('puts ids alone in the address', () => {
  expect(sharePaymentPath(HERE)).toBe(`/shares/accounts/pay?member=${HERE}`);
  expect(sharePaymentPath(HERE, THERE)).toBe(
    `/shares/accounts/pay?member=${HERE}&product=${THERE}`,
  );
});
