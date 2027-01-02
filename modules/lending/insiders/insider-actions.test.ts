import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '64000000-0000-4000-8000-000000000031';
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: vi.fn(),
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// Validates and runs as the real one does; a refusal carries its code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return {
        ok: false,
        formError: 'Check the highlighted fields and try again.',
        fieldErrors: Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
        ),
        code: 'validation_failed',
        requestId: null,
      };
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return {
        ok: false,
        formError: 'Generic.',
        fieldErrors: {},
        code: error.message,
        requestId: 'r',
      };
    }
    return { ok: true };
  },
}));
const { findMember } = vi.hoisted(() => ({
  findMember: vi.fn<(number: string) => Promise<string | null>>(),
}));
vi.mock('@/modules/payments/receipts/receipt-payer', async (original) => ({
  ...(await original<object>()),
  findMember: (number: string) => findMember(number),
}));
class Refused extends Error {}

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const {
  approveInsider,
  approveInsiderEnd,
  cancelInsiderEnd,
  proposeInsider,
  rejectInsider,
  setInsiderEnd,
  withdrawInsider,
} = await import('./insider-actions');
const { NEW_INSIDER } = await import('./insider-schemas');

const INSIDERS = '/api/v1/loan-insiders';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const entry = (over: Record<string, unknown> = {}) =>
  form({
    values: JSON.stringify({
      ...NEW_INSIDER,
      ...{ memberNumber: 'GF-000001', capacity: 'BOARD', effectiveFrom: '2026-01-01' },
      ...over,
    }),
  });
const relative = { capacity: 'RELATED', relatedNumber: 'GF-000002', relationship: 'SPOUSE' };

beforeEach(() => {
  apiPost.mockReset();
  findMember.mockReset();
});

describe('proposing an entry', () => {
  it('finds both members by number, and opens the record', async () => {
    findMember.mockImplementation((number) => Promise.resolve(`id of ${number}`));
    apiPost.mockResolvedValue({ id: ID });
    await expect(proposeInsider(null, entry(relative))).rejects.toThrow(
      `REDIRECT:/loans/insiders/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(
      INSIDERS,
      {
        member_id: 'id of GF-000001',
        capacity: 'RELATED',
        related_to_member_id: 'id of GF-000002',
        relationship: 'SPOUSE',
        effective_from: '01-01-2026',
      },
      KEY,
    );
  });

  it('says which number nobody has, and sends nothing', async () => {
    findMember.mockResolvedValue(null);
    expect(await proposeInsider(null, entry())).toMatchObject({
      ok: false,
      fieldErrors: { memberNumber: expect.any(String) },
    });
    findMember.mockImplementation((number) =>
      Promise.resolve(number === 'GF-000001' ? 'found' : null),
    );
    expect(await proposeInsider(null, entry(relative))).toMatchObject({
      ok: false,
      fieldErrors: { relatedNumber: expect.any(String) },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a login the platform refuses beside its field', async () => {
    findMember.mockResolvedValue('found');
    apiPost.mockRejectedValue(new Refused('lending.login_taken'));
    expect(await proposeInsider(null, entry())).toMatchObject({
      fieldErrors: { userId: expect.any(String) },
    });
  });
});

describe('acts on an entry', () => {
  it.each([
    ['approve', approveInsider],
    ['withdraw', withdrawInsider],
    ['end/approve', approveInsiderEnd],
    ['end/cancel', cancelInsiderEnd],
  ] as const)('sends %s for the entry it names', async (path, act) => {
    apiPost.mockResolvedValue({});
    expect(await act(null, form({ id: ID }))).toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(`${INSIDERS}/${ID}/${path}`, expect.anything(), KEY);
  });

  it('sends the reason of a rejection, and the last day of an entry', async () => {
    apiPost.mockResolvedValue({});
    await rejectInsider(null, form({ id: ID, reason: 'Left the board' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${INSIDERS}/${ID}/reject`,
      { reason: 'Left the board' },
      KEY,
    );
    await setInsiderEnd(null, form({ id: ID, endsOn: '2026-09-30' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${INSIDERS}/${ID}/end`,
      { ends_on: '30-09-2026' },
      KEY,
    );
  });

  it('puts an end that is too early beside its field', async () => {
    apiPost.mockRejectedValue(new Refused('lending.insider_end_invalid'));
    expect(await setInsiderEnd(null, form({ id: ID, endsOn: '2020-09-30' }))).toMatchObject({
      fieldErrors: { endsOn: expect.any(String) },
    });
  });
});
