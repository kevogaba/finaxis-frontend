import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { DecisionFormValues } from './decision-schemas';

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
class Refused extends Error {}

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const { decideOnApplication } = await import('./application-actions');

const form = (over: Partial<DecisionFormValues>, fields: Record<string, string> = {}) => {
  const data = new FormData();
  const values = {
    ...{ outcome: 'yes', refusalCode: '', setAside: [], note: '', noInterest: true },
    ...over,
  };
  const all = {
    ...{ idempotencyKey: KEY, applicationId: ID, rowVersion: '4', stage: 'COMMITTEE' },
    ...{ lessThanAsked: '', values: JSON.stringify(values), ...fields },
  };
  for (const [name, value] of Object.entries(all)) data.set(name, value);
  return data;
};
const sent = () => apiPost.mock.calls[0]?.[1];

beforeEach(() => {
  apiPost.mockReset();
  apiPost.mockResolvedValue({});
});

describe('decideOnApplication', () => {
  it('says yes in the words of the step, once, and goes back to the application', async () => {
    await expect(decideOnApplication(null, form({}))).rejects.toThrow(
      `REDIRECT:/loans/applications/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/loan-applications/${ID}/decisions`,
      { row_version: 4, outcome: 'APPROVE', no_interest_declared: true },
      KEY,
    );
  });

  it('sends a lower amount, its note and what is set aside with a yes only', async () => {
    const fields = { lessThanAsked: '40000' };
    const said = { note: 'Well known.', setAside: ['NET_PAY'] } as Partial<DecisionFormValues>;
    await expect(decideOnApplication(null, form(said, fields))).rejects.toThrow('REDIRECT');
    expect(sent()).toMatchObject({
      ...{ amount: '40000', overridden_rules: ['NET_PAY'], reason: 'Well known.' },
    });
    apiPost.mockClear();
    await expect(
      decideOnApplication(null, form({ ...said, outcome: 'return' }, fields)),
    ).rejects.toThrow('REDIRECT');
    expect(sent()).toEqual({
      ...{ row_version: 4, outcome: 'RETURN', no_interest_declared: true, reason: 'Well known.' },
    });
  });

  it('sends the reason the member is told with a refusal', async () => {
    await expect(
      decideOnApplication(
        null,
        form({ outcome: 'refuse', refusalCode: 'TOO_MUCH_DEBT', note: 'Three loans.' }),
      ),
    ).rejects.toThrow('REDIRECT');
    expect(sent()).toMatchObject({ outcome: 'REJECT', refusal_code: 'TOO_MUCH_DEBT' });
  });

  it('sends nothing until it is complete', async () => {
    expect(await decideOnApplication(null, form({ noInterest: false }))).toMatchObject({
      ok: false,
    });
    expect(await decideOnApplication(null, form({}, { lessThanAsked: '40000' }))).toMatchObject({
      ok: false,
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('explains a refusal of the platform', async () => {
    apiPost.mockRejectedValue(new Refused('lending.authority_limit_exceeded'));
    expect(await decideOnApplication(null, form({}))).toMatchObject({
      formError: expect.stringContaining('above what you may approve') as string,
    });
  });
});
