import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, findMember } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  findMember: vi.fn<(number: string) => Promise<string | null>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
vi.mock('../receipts/receipt-payer', () => ({
  findMember: (number: string) => findMember(number),
  NO_SUCH_MEMBER: { ok: false, fieldErrors: { memberNumber: 'No member has this number.' } },
}));
// Validates and runs as the real one does; a refusal carries its code.
class Refused extends Error {}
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
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code: error.message };
    }
    return { ok: true };
  },
}));

const { approveClaim, rejectClaim, sayWhose, withdrawClaim } =
  await import('./unidentified-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const OTHER = '5f000000-0000-4000-8000-000000000002';
const form = (values: Record<string, string>) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const say = (values: Record<string, string>) =>
  sayWhose(
    null,
    form({
      itemId: ID,
      values: JSON.stringify({
        ...{ memberNumber: '', employerId: '', refundReference: '', reason: 'Seen.' },
        ...values,
      }),
    }),
  );

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({});
  findMember.mockReset().mockResolvedValue(OTHER);
});

describe('saying whose it is', () => {
  it('sends only what goes with the answer', async () => {
    // What was typed before the kind changed is not sent.
    await say({ kind: 'IDENTIFY', memberNumber: 'GF-000005', refundReference: 'FT1' });
    await say({ kind: 'EMPLOYER', employerId: OTHER });
    await say({ kind: 'REFUND', refundReference: 'FT1', memberNumber: 'GF-000005' });
    expect(apiPost.mock.calls.map(([, body]) => body)).toEqual([
      { kind: 'IDENTIFY', reason: 'Seen.', member_id: OTHER },
      { kind: 'EMPLOYER', reason: 'Seen.', employer_id: OTHER },
      { kind: 'REFUND', reason: 'Seen.', refund_reference: 'FT1' },
    ]);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/suspense-items/${ID}/resolutions`,
      expect.anything(),
      KEY,
    );
  });

  it('writes nothing when no member has the number', async () => {
    findMember.mockResolvedValue(null);
    expect(await say({ kind: 'IDENTIFY', memberNumber: 'GF-9' })).toMatchObject({
      fieldErrors: { memberNumber: 'No member has this number.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a refusal of the member on its field', async () => {
    apiPost.mockRejectedValue(new Refused('payments.receipt_member_left'));
    expect(await say({ kind: 'IDENTIFY', memberNumber: 'GF-000005' })).toMatchObject({
      fieldErrors: { memberNumber: 'This member has left the institution.' },
    });
  });
});

describe('deciding', () => {
  it('sends each act to its own route', async () => {
    await approveClaim(null, form({ claimId: ID }));
    await rejectClaim(null, form({ claimId: ID, reason: 'Not hers.' }));
    await withdrawClaim(null, form({ claimId: ID }));
    expect(apiPost.mock.calls.map(([path, body]) => [path, body])).toEqual([
      [`/api/v1/suspense-resolutions/${ID}/approve`, {}],
      [`/api/v1/suspense-resolutions/${ID}/reject`, { reason: 'Not hers.' }],
      [`/api/v1/suspense-resolutions/${ID}/withdraw`, {}],
    ]);
  });

  it('says why the own answer waits for a colleague', async () => {
    apiPost.mockRejectedValue(new Refused('payments.suspense_resolution_self_decision'));
    expect(await approveClaim(null, form({ claimId: ID }))).toMatchObject({
      formError: 'You gave this answer, so a colleague must approve it.',
    });
  });
});
