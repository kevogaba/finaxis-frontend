import { describe, expect, it, vi, beforeEach } from 'vitest';
import type * as ActionResultModule from '@/lib/api/action-result';
import { BackendApiError } from '@/auth/backend-api';
import { derivedKey } from '@/lib/api/derived-key';
import type { WithdrawalOutlook } from './withdrawal-contract';
import { tillSavingsProblem } from './till-savings-rules';
import { tillSavingsSchema } from './till-savings-schemas';

const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));
vi.mock('@/lib/api/action-result', (): Partial<typeof ActionResultModule> => ({
  runServerAction: async (schema, formData, run) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    const failed = (code: string | null) => ({
      ...{ ok: false as const, formError: 'It failed.', fieldErrors: {}, code },
      requestId: null,
    });
    if (!parsed.success) return failed('validation_failed');
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof BackendApiError)) throw error;
      return failed(error.code);
    }
    return { ok: true };
  },
}));
const { takeOutAtTill } = await import('./withdrawal-actions');

const ACCOUNT = '60100000-0000-4000-8000-000000000001';
const PAYOUT = '60600000-0000-4000-8000-000000000001';
const SESSION = '5f000000-0000-4000-8000-000000000101';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const outlook = (over: Partial<WithdrawalOutlook> = {}) =>
  ({
    ...{ currencyCode: 'KES', balance: '24000.00', maximum: '23500.00', charge: null },
    ...{ noticeAbove: null, noticeDays: null, requiredSignatories: null, refusals: [] },
    ...over,
  }) as unknown as WithdrawalOutlook;

describe('savings a teller may pay', () => {
  it('are bounded by the account, the by-laws and the till', () => {
    expect(tillSavingsProblem('4000', outlook(), '5000')).toBeNull();
    expect(tillSavingsProblem('5000.01', outlook(), '5000')).toMatch(/^Your till holds/);
    expect(tillSavingsProblem('23500.01', outlook(), '90000')).toMatch(/^No more than/);
    expect(tillSavingsProblem('20000', outlook({ noticeAbove: '15000' }), '90000')).toMatch(
      /notice/,
    );
    const frozen = outlook({ refusals: ['deposits.account_not_open'] });
    expect(tillSavingsProblem('1', frozen, '90000')).toMatch(/isn’t open/);
  });

  it('need the account, the signatures and the document', () => {
    const accounts = [{ id: ACCOUNT, label: 'One', outlook: outlook({ requiredSignatories: 1 }) }];
    const check = (values: object) =>
      tillSavingsSchema(accounts, '90000')
        .safeParse({
          accountId: ACCOUNT,
          amount: '10',
          signedBy: [],
          identity: 'PASSPORT',
          ...values,
        })
        .error?.issues.map(({ path }) => path[0]);
    expect(check({ signedBy: [SESSION] })).toBeUndefined();
    expect(check({})).toEqual(['signedBy']);
    expect(check({ signedBy: [SESSION], accountId: '' })).toEqual(['accountId']);
    expect(check({ signedBy: [SESSION], identity: '' })).toEqual(['identity']);
  });
});

describe('taking savings out at a till', () => {
  const values = { accountId: ACCOUNT, amount: '4000', signedBy: [], identity: 'PASSPORT' };
  const pay = () => {
    const data = new FormData();
    data.set('idempotencyKey', KEY);
    data.set('sessionId', SESSION);
    data.set('values', JSON.stringify(values));
    return takeOutAtTill(null, data);
  };
  beforeEach(() => {
    apiPost.mockReset().mockResolvedValueOnce({ payout_id: PAYOUT });
  });

  it('takes the money, then pays it, each under its own key', async () => {
    apiPost.mockResolvedValueOnce({});
    await expect(pay()).rejects.toThrow(`REDIRECT:/payments/payouts/${PAYOUT}?paid=1`);
    expect(apiPost.mock.calls).toEqual([
      [
        `/api/v1/deposits/savings-accounts/${ACCOUNT}/withdrawals`,
        { amount: '4000', channel: 'CASH', signed_by: [] },
        KEY,
      ],
      [`/api/v1/till-sessions/${SESSION}/payouts`, { payout_id: PAYOUT }, derivedKey(KEY, PAYOUT)],
    ]);
  });

  it('goes to the payout when the till may not pay it', async () => {
    const page = `REDIRECT:/payments/till/pay/${PAYOUT}?taken=`;
    apiPost.mockRejectedValueOnce(
      new BackendApiError(403, { code: 'payments.authority_limit_exceeded' }),
    );
    await expect(pay()).rejects.toThrow(`${page}above`);
    apiPost
      .mockResolvedValueOnce({ payout_id: PAYOUT })
      .mockRejectedValueOnce(new BackendApiError(409, { code: 'payments.till_cash_insufficient' }));
    await expect(pay()).rejects.toThrow(`${page}1`);
  });

  it('asks for another try when nobody knows whether it was paid', async () => {
    apiPost.mockRejectedValueOnce(new BackendApiError(503));
    await expect(pay()).resolves.toMatchObject({
      ok: false,
      formError: expect.stringContaining('don’t give the cash yet') as string,
    });
  });

  it('says why when nothing left the account', async () => {
    apiPost
      .mockReset()
      .mockRejectedValueOnce(new BackendApiError(409, { code: 'deposits.term_running' }));
    await expect(pay()).resolves.toMatchObject({
      formError: expect.stringContaining('Nothing was taken out') as string,
    });
    expect(apiPost).toHaveBeenCalledTimes(1);
  });
});
