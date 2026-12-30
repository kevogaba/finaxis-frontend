import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, apiPostFile } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiPostFile: vi.fn<(path: string, file: File, key: string) => Promise<unknown>>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiPostFile,
}));
// Validates and runs as the real one does; a refusal carries its code.
class Refused extends Error {
  constructor(
    code: string,
    readonly field?: string,
  ) {
    super(code);
  }
}
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, code: 'validation_failed', fieldErrors: {} };
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      const { message: code, field } = error;
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code, field };
    }
    return { ok: true };
  },
}));

const { importRemittance, joinPayment, rejectRemittance, approveRemittance } =
  await import('./remittance-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const CYCLE = '5f000000-0000-4000-8000-000000001801';
const ID = '5f000000-0000-4000-8000-000000001811';
const PAYMENT = '5f000000-0000-4000-8000-000000000451';
const LAYOUT = '5e000000-0000-4000-8000-000000000005';
const API = '/api/v1/checkoff-remittances';

const form = (entries: Record<string, string | File>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...entries })) {
    data.set(name, value);
  }
  return data;
};
const joining = (covers: 'yes' | 'no', people = '') =>
  form({
    ...{ cycleId: CYCLE, remittanceId: ID, covers },
    values: JSON.stringify({ receiptId: PAYMENT, results: [], people }),
  });

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({});
  apiPostFile.mockReset().mockResolvedValue({ id: ID });
});

it('imports the file with its month and layout, and opens it', async () => {
  const data = form({
    ...{ cycleId: CYCLE, values: JSON.stringify({ layoutId: LAYOUT }) },
    file: new File(['Payroll no,Deducted\nTF/00102,3500'], 'september.csv', { type: 'text/csv' }),
  });
  await expect(importRemittance(null, data)).rejects.toThrow(
    `REDIRECT:/payments/check-off/${CYCLE}/files/${ID}`,
  );
  const [path, file, key] = apiPostFile.mock.calls[0] ?? [];
  expect(path).toBe(`${API}?checkoff_cycle_id=${CYCLE}&file_profile_id=${LAYOUT}`);
  expect(file?.type).toBe('application/octet-stream');
  expect(key).toBe(KEY);
});

describe('joinPayment', () => {
  it('sends who stays unpaid, and nobody when the payment covers the file', async () => {
    await expect(joinPayment(null, joining('no', 'TF/00388, 500'))).rejects.toThrow('REDIRECT:');
    await expect(joinPayment(null, joining('yes', 'TF/00388, 0'))).rejects.toThrow('REDIRECT:');
    expect(apiPost.mock.calls.map(([path, body]) => [path, body.unpaid])).toEqual([
      [`${API}/${ID}/submit`, [{ payroll_number: 'TF/00388', amount: '500' }]],
      [`${API}/${ID}/submit`, []],
    ]);
  });

  it('names the person the platform refused', async () => {
    apiPost.mockRejectedValue(new Refused('payments.checkoff_unpaid_invalid', 'unpaid[1]'));
    expect(await joinPayment(null, joining('no', 'TF/1, 5\nTF/2, 6'))).toMatchObject({
      formError: expect.stringContaining('Payroll number TF/2') as string,
    });
  });
});

it('rejects with a reason, and says why the one who asked can’t approve', async () => {
  expect(await rejectRemittance(null, form({ remittanceId: ID, reason: ' ' }))).toMatchObject({
    ok: false,
  });
  await rejectRemittance(null, form({ remittanceId: ID, reason: ' Wrong month ' }));
  expect(apiPost).toHaveBeenCalledWith(`${API}/${ID}/reject`, { reason: 'Wrong month' }, KEY);
  apiPost.mockRejectedValue(new Refused('payments.checkoff_remittance_self_decision'));
  expect(await approveRemittance(null, form({ remittanceId: ID }))).toMatchObject({
    formError: expect.stringContaining('somebody else must decide') as string,
  });
});
