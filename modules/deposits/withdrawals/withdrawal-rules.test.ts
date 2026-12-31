import { describe, expect, it } from 'vitest';
import {
  leftAfter,
  noticeIsOver,
  offersWithdrawal,
  whereItIs,
  withdrawalProblem,
  withdrawalRefusals,
  withdrawsAt,
} from './withdrawal-rules';
import { payNoticeSchema, paymentBody, withdrawalFormSchema } from './withdrawal-schemas';

const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ') ?? null;
const HERE = '10000000-0000-4000-8000-000000000001';
const SIGNER = '1e000000-0000-4000-8000-000000000001';
const OTHER = '1e000000-0000-4000-8000-000000000004';
const limits = {
  currencyCode: 'KES',
  balance: '24000.00',
  available: '24000.00',
  maximum: '23500.00',
  charge: '30.00',
  noticeAbove: '15000.00',
  requiredSignatories: null as number | null,
};
const codes = ['savings.withdraw', 'savings.view'];
const teller = {
  permissions: codes,
  branchPermissions: Object.fromEntries(codes.map((code) => [code, [HERE]])),
};
const wide = { permissions: codes, tenantPermissions: codes };

describe('where money may be taken out', () => {
  it('is at the account’s branch, once that branch is selected', () => {
    expect(withdrawsAt(teller, HERE, HERE)).toBe('ready');
    expect(withdrawsAt(teller, HERE, 'elsewhere')).toBe('none');
    expect(withdrawsAt(wide, null, HERE)).toBe('select-branch');
  });

  it('is offered on open savings only', () => {
    const savings = {
      ...{ name: null, target: null, lastMemberActivityOn: null, dormantSince: null },
      termRunning: false,
    };
    const account = { status: 'OPEN' as const, branchId: HERE, savings };
    expect(offersWithdrawal(wide, account)).toBe(true);
    expect(offersWithdrawal(wide, { ...account, savings: null })).toBe(false);
    expect(offersWithdrawal(wide, { ...account, status: 'FROZEN' })).toBe(false);
    expect(offersWithdrawal(wide, { ...account, savings: { ...savings, termRunning: true } })).toBe(
      false,
    );
  });
});

describe('an amount to take out', () => {
  it('is bounded by what can go now', () => {
    expect(withdrawalProblem('0', limits)).toMatch(/above zero/);
    expect(plain(withdrawalProblem('23500.01', { ...limits, noticeAbove: null }))).toBe(
      'No more than KES 23,500.00 can be taken out now.',
    );
    expect(withdrawalProblem('15000', limits)).toBeNull();
  });

  it('may be more than there is when it only gives notice', () => {
    expect(withdrawalProblem('90000', limits)).toBeNull();
    expect(leftAfter('90000', limits)).toBeNull();
  });

  it('leaves the balance less the charge, never below zero', () => {
    expect(Number(leftAfter('4000', limits))).toBe(19970);
    const small = { ...limits, balance: '1000.00', available: '1000.00', maximum: '1000.00' };
    expect(Number(leftAfter('990', small))).toBe(0);
    // Money on hold never pays the charge.
    const held = { ...small, balance: '1500.00' };
    expect(Number(leftAfter('990', held))).toBe(500);
    expect(Number(leftAfter('1000', held))).toBe(500);
    expect(leftAfter('', limits)).toBeNull();
  });

  it('needs the signatures the mandate asks for, but not for a notice', () => {
    const schema = withdrawalFormSchema({ ...limits, requiredSignatories: 2 });
    const values = { amount: '5000', channel: 'CASH' as const, signedBy: [SIGNER] };
    expect(schema.safeParse(values).error?.issues.map(({ path }) => path)).toEqual([['signedBy']]);
    expect(schema.safeParse({ ...values, signedBy: [SIGNER, OTHER] }).success).toBe(true);
    expect(schema.safeParse({ ...values, amount: '16000', signedBy: [] }).success).toBe(true);
    expect(payNoticeSchema(1).safeParse({ channel: 'BANK', signedBy: [] }).success).toBe(false);
    expect(payNoticeSchema(null).safeParse({ channel: 'BANK', signedBy: [] }).success).toBe(true);
  });

  it('sends no way of paying when the member’s own is wanted', () => {
    expect(paymentBody({ channel: 'PREFERRED', signedBy: [] })).toEqual({
      channel: null,
      signed_by: [],
    });
  });
});

describe('what a withdrawal says', () => {
  it('explains every refusal, a new one too', () => {
    expect(withdrawalRefusals(['deposits.term_running', 'deposits.new_code'])).toEqual([
      expect.stringContaining('fixed for a period'),
      'The platform doesn’t allow it now.',
    ]);
  });

  it('can be paid from the day its notice ends', () => {
    const notice = { status: 'NOTICE' as const, availableOn: '07-09-2026' };
    expect(noticeIsOver(notice, '2026-09-06')).toBe(false);
    expect(noticeIsOver(notice, '2026-09-07')).toBe(true);
    expect(noticeIsOver({ ...notice, status: 'CANCELLED' }, '2026-09-08')).toBe(false);
  });

  it('says where the money is, as far as the reader may see', () => {
    const posted = { status: 'POSTED' as const, availableOn: null };
    const cash = { status: 'PENDING' as const, channel: 'CASH' as const, tellerDecides: true };
    expect(whereItIs(posted, cash)).toBe('Waiting at the till');
    expect(whereItIs(posted, { ...cash, channel: 'BANK' })).toBe('Waiting for a payment file');
    expect(whereItIs(posted, { ...cash, status: 'CONFIRMED' })).toBe('Paid');
    expect(whereItIs(posted, null)).toBeNull();
    expect(whereItIs({ status: 'NOTICE', availableOn: '11-09-2026' }, null)).toMatch(
      /^Can be paid from 11 Sep/,
    );
  });
});
