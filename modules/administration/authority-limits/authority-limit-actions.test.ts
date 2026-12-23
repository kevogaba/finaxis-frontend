import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost, redirect, refresh, runServerAction } = vi.hoisted(() => ({
  apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
    Promise.resolve<unknown>({}),
  ),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  refresh: vi.fn(),
  runServerAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) as unknown }));
vi.mock('next/cache', () => ({
  refresh: () => {
    refresh();
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// The real runServerAction validates the form, then runs the write and maps a backend refusal to a
// failure with its code; this stand-in does the same and lets a redirect propagate as the real one.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./authority-limit-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const LIMIT = '0195f2a0-1111-7000-8000-000000000001';
const ROLE = '09000000-0000-4000-8000-000000000007';
const PATH = '/api/v1/tenant/authority-limits';

const CREATED = {
  id: '0195f2a4-7c1e-7d2a-9b6e-3f1a2c4d5e6f',
  subject_type: 'ROLE',
  role_id: ROLE,
  user_id: null,
  operation_class: 'JOURNAL_APPROVE',
  currency_code: 'KES',
  max_amount: '250000.000000',
  effective_from: '01-10-2026',
  effective_to: null,
  status: 'PENDING',
  proposed_by: LIMIT,
  proposed_at: '2026-09-07T09:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  row_version: 1,
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const PROPOSAL = {
  idempotencyKey: KEY,
  currencyCode: 'KES',
  subjectType: 'ROLE',
  roleId: ROLE,
  userId: '',
  operationClass: 'JOURNAL_APPROVE',
  maxAmount: '250000',
  effectiveFrom: '2026-10-01',
  effectiveTo: '',
};

type Run = (input: unknown) => Promise<unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  runServerAction.mockImplementation(async (schema: z.ZodType, formData: FormData, run: Run) => {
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
      if (error instanceof BackendApiError) {
        return {
          ok: false,
          formError: 'generic',
          fieldErrors: {},
          code: error.code,
          requestId: error.requestId,
        };
      }
      throw error;
    }
    return { ok: true };
  });
});

describe('authority limit actions', () => {
  describe('propose', () => {
    it('posts the snake_case body under the form key, then opens the new limit', async () => {
      apiPost.mockResolvedValueOnce(CREATED);

      await expect(actions.proposeAuthorityLimit(null, form({ ...PROPOSAL }))).rejects.toThrow(
        `NEXT_REDIRECT:/admin/authority-limits/${CREATED.id}`,
      );

      expect(apiPost).toHaveBeenCalledWith(
        PATH,
        {
          subject_type: 'ROLE',
          role_id: ROLE,
          user_id: null,
          operation_class: 'JOURNAL_APPROVE',
          currency_code: 'KES',
          max_amount: '250000',
          effective_from: '01-10-2026',
          effective_to: null,
        },
        KEY,
      );
    });

    it('answers a refusal with its code and posts nothing when the form is invalid', async () => {
      apiPost.mockRejectedValueOnce(
        new BackendApiError(409, { code: 'iam.authority_limit_pending_exists', requestId: 'r1' }),
      );
      await expect(
        actions.proposeAuthorityLimit(null, form({ ...PROPOSAL })),
      ).resolves.toMatchObject({
        ok: false,
        code: 'iam.authority_limit_pending_exists',
        requestId: 'r1',
      });

      apiPost.mockClear();
      await expect(
        actions.proposeAuthorityLimit(null, form({ ...PROPOSAL, roleId: '' })),
      ).resolves.toMatchObject({ ok: false, code: 'validation_failed' });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('refuses a key that is not a UUID before any call', async () => {
      await expect(
        actions.proposeAuthorityLimit(null, form({ ...PROPOSAL, idempotencyKey: 'nope' })),
      ).resolves.toMatchObject({ ok: false, code: 'validation_failed' });
      expect(apiPost).not.toHaveBeenCalled();
    });
  });

  describe('approve and withdraw', () => {
    it('approves a limit with an empty body under the form key', async () => {
      await expect(
        actions.approveAuthorityLimit(null, form({ idempotencyKey: KEY, limitId: LIMIT })),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledWith(`${PATH}/${LIMIT}/approve`, {}, KEY);
    });

    it('withdraws a limit with an empty body under the form key', async () => {
      await expect(
        actions.withdrawAuthorityLimit(null, form({ idempotencyKey: KEY, limitId: LIMIT })),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledWith(`${PATH}/${LIMIT}/withdraw`, {}, KEY);
    });

    it('refuses a malformed limit id before any call', async () => {
      await expect(
        actions.approveAuthorityLimit(null, form({ idempotencyKey: KEY, limitId: 'x' })),
      ).resolves.toMatchObject({ ok: false, code: 'validation_failed' });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('answers the named refusal of an approval by its code', async () => {
      apiPost.mockRejectedValueOnce(
        new BackendApiError(403, { code: 'iam.authority_limit_self_decision' }),
      );
      await expect(
        actions.approveAuthorityLimit(null, form({ idempotencyKey: KEY, limitId: LIMIT })),
      ).resolves.toMatchObject({ ok: false, code: 'iam.authority_limit_self_decision' });
    });
  });

  describe('reject', () => {
    it('rejects with the reason under the form key', async () => {
      await expect(
        actions.rejectAuthorityLimit(
          null,
          form({ idempotencyKey: KEY, limitId: LIMIT, reason: '  Too high for this role.  ' }),
        ),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledWith(
        `${PATH}/${LIMIT}/reject`,
        { reason: 'Too high for this role.' },
        KEY,
      );
    });

    it('refuses a reason too short to say anything, before any call', async () => {
      await expect(
        actions.rejectAuthorityLimit(
          null,
          form({ idempotencyKey: KEY, limitId: LIMIT, reason: 'no' }),
        ),
      ).resolves.toMatchObject({ ok: false, code: 'validation_failed' });
      expect(apiPost).not.toHaveBeenCalled();
    });
  });
});
