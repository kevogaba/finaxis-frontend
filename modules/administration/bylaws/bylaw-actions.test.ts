import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiPost, redirect, runServerAction } = vi.hoisted(() => ({
  apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
    Promise.resolve<unknown>({}),
  ),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  runServerAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) as unknown }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// Stands in for the real one's order: validate the form, then run the write.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./bylaw-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0195f2a0-1111-7000-8000-000000000001';
const PATH = '/api/v1/tenant/bylaws';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  runServerAction.mockImplementation(
    async (schema: z.ZodType, formData: FormData, run: (input: unknown) => Promise<unknown>) => {
      const parsed = schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return { ok: false, fields: parsed.error.issues.map((i) => i.path[0]) };
      await run(parsed.data);
      return { ok: true };
    },
  );
});

const PROPOSAL = {
  idempotencyKey: KEY,
  currencyCode: 'KES',
  effectiveFrom: '2027-01-01',
  entranceFee: '500',
  exitNoticeDays: '60',
  dormancyMonths: '12',
  allowedMemberTypes: 'INDIVIDUAL',
  minimumShareCapital: '',
  shareBuildupMonths: '',
  dividendBasis: '',
  dividendEligibility: '',
  dividendDeductsShareArrears: '',
  dividendDefaultPayoutRoute: '',
  paysFirst: '',
  paysSecond: '',
  paysThird: '',
  paysFourth: '',
  excessMoneyRoute: '',
  chequeBounceFee: '',
  minimumMonthlyDeposit: '',
  depositInterestBasis: '',
  depositInterestSource: '',
  depositInterestRoute: '',
  withdrawalNoticeAbove: '',
  withdrawalNoticeDays: '',
  loanDepositMultiple: '',
  loanMinimumNetPayPercent: '',
  loanMinimumMembershipMonths: '',
  loanMinimumShareCapital: '',
};

describe('by-law actions', () => {
  it('proposes under the form key, then opens the new version', async () => {
    apiPost.mockResolvedValueOnce({
      id: ID,
      version_number: 1,
      status: 'PENDING',
      effective_from: '01-01-2027',
      effective_to: null,
      parameters: {
        entrance_fee: { amount: '500', currency: 'KES' },
        exit_notice_days: 60,
        dormancy_months: 12,
        allowed_member_types: ['INDIVIDUAL'],
      },
      proposed_by: ID,
      proposed_at: '2026-12-01T09:00:00Z',
      decided_by: null,
      decided_at: null,
      decision_reason: null,
      row_version: 0,
    });
    await expect(actions.proposeBylaws(null, form(PROPOSAL))).rejects.toThrow(
      `NEXT_REDIRECT:/admin/bylaws/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      PATH,
      expect.objectContaining({ effective_from: '01-01-2027' }),
      KEY,
    );
  });

  it('posts nothing when a value is invalid', async () => {
    await expect(
      actions.proposeBylaws(null, form({ ...PROPOSAL, exitNoticeDays: '400' })),
    ).resolves.toEqual({ ok: false, fields: ['exitNoticeDays'] });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('approves and withdraws at their own paths, with an empty body', async () => {
    await actions.approveBylaws(null, form({ idempotencyKey: KEY, versionId: ID }));
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/approve`, {}, KEY);
    await actions.withdrawBylaws(null, form({ idempotencyKey: KEY, versionId: ID }));
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/withdraw`, {}, KEY);
  });

  it('rejects with the reason, and needs one', async () => {
    const fields = { idempotencyKey: KEY, versionId: ID };
    await actions.rejectBylaws(null, form({ ...fields, reason: ' Not as adopted. ' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/${ID}/reject`,
      { reason: 'Not as adopted.' },
      KEY,
    );
    apiPost.mockClear();
    await expect(actions.rejectBylaws(null, form({ ...fields, reason: '  ' }))).resolves.toEqual({
      ok: false,
      fields: ['reason'],
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('never builds a path from a malformed id', async () => {
    await actions.approveBylaws(null, form({ idempotencyKey: KEY, versionId: '../users' }));
    expect(apiPost).not.toHaveBeenCalled();
  });
});
