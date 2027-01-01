import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const ID = '64400000-0000-4000-8000-000000000107';
const LOAN = '64100000-0000-4000-8000-000000000107';
const SIGNER = '1e000000-0000-4000-8000-000000000001';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
type Sent = (path: string, body: unknown, key: string) => Promise<unknown>;
const { apiPost, apiPostFile } = vi.hoisted(() => ({
  apiPost: vi.fn<Sent>(),
  apiPostFile: vi.fn<Sent>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet: vi.fn(), apiPost, apiPostFile }));
// Validates and runs as the real one does; a refusal carries its code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    const failed = (code: string, fieldErrors = {}) => ({
      ...{ ok: false, formError: 'Generic.', fieldErrors, code, requestId: null },
    });
    if (!parsed.success) {
      return failed(
        'validation_failed',
        Object.fromEntries(parsed.error.issues.map((each) => [each.path.join('.'), each.message])),
      );
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return failed(error.message);
    }
    return { ok: true };
  },
}));
class Refused extends Error {}

const { payOut, recordSigning } = await import('./agreement-actions');

const form = (values: object, more: Record<string, string | File> = {}) => {
  const data = new FormData();
  const all = { idempotencyKey: KEY, applicationId: ID, rowVersion: '4', ...more };
  for (const [name, value] of Object.entries(all)) data.set(name, value);
  data.set('values', JSON.stringify(values));
  return data;
};
const file = new File(['%PDF-1.4'], 'agreement.pdf', { type: 'application/pdf' });

beforeEach(() => {
  apiPost.mockReset();
  apiPostFile.mockReset();
});

describe('recordSigning', () => {
  it('sends the paper as the body and every signer in the address', async () => {
    const second = '1e000000-0000-4000-8000-000000000005';
    await expect(
      recordSigning(null, form({ signedBy: [SIGNER, second], seen: true }, { file })),
    ).rejects.toThrow(`REDIRECT:/loans/applications/${ID}/offer`);
    const [path, body, key] = apiPostFile.mock.calls[0] ?? [];
    expect(path).toContain(
      `/${ID}/acceptance?row_version=4&signed_by=${SIGNER}&signed_by=${second}`,
    );
    expect(body).toBeInstanceOf(File);
    expect(key).toBe(KEY);
  });

  it('sends nothing until the signature was checked', async () => {
    const result = await recordSigning(null, form({ signedBy: [], seen: false }, { file }));
    expect(result.ok).toBe(false);
    expect(apiPostFile).not.toHaveBeenCalled();
  });

  it('puts a refusal about the signers on them', async () => {
    apiPostFile.mockRejectedValue(new Refused('lending.signatories_invalid'));
    expect(
      await recordSigning(null, form({ signedBy: [SIGNER], seen: true }, { file })),
    ).toMatchObject({ ok: false, formError: expect.stringMatching(/too few of them/) as string });
  });
});

describe('payOut', () => {
  it('names an amount only for a part, and opens the payouts of the loan', async () => {
    apiPost.mockResolvedValue({ loan_id: LOAN });
    const whole = form({ channel: 'BANK' }, { amount: '' });
    await expect(payOut(null, whole)).rejects.toThrow(`REDIRECT:/loans/accounts/${LOAN}/payouts`);
    expect(apiPost.mock.calls[0]?.[1]).toEqual({ row_version: 4, channel: 'BANK' });
    await expect(payOut(null, form({ channel: 'SAVINGS' }, { amount: '15000' }))).rejects.toThrow(
      'REDIRECT',
    );
    expect(apiPost.mock.calls[1]?.[1]).toMatchObject({ channel: 'SAVINGS', amount: '15000' });
  });

  it('never pays in cash', async () => {
    expect((await payOut(null, form({ channel: 'CASH' }, { amount: '' }))).ok).toBe(false);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says who can’t pay it out', async () => {
    apiPost.mockRejectedValue(new Refused('lending.payer_approved_loan'));
    expect(await payOut(null, form({ channel: 'BANK' }, { amount: '' }))).toMatchObject({
      formError: expect.stringMatching(/the last to approve/) as string,
    });
  });
});
