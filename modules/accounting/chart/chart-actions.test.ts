import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiPatch, apiPost, redirect, refresh, runServerAction, unstableRethrow, ApiFailure } =
  vi.hoisted(() => {
    /** A backend refusal as the real runServerAction reads it: its problem code. */
    class ApiFailure extends Error {
      constructor(readonly code: string) {
        super('backend refused');
      }
    }
    return {
      apiPatch: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
        Promise.resolve<unknown>({}),
      ),
      apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
        Promise.resolve<unknown>({}),
      ),
      redirect: vi.fn((to: string) => {
        throw new Error(`NEXT_REDIRECT:${to}`);
      }),
      refresh: vi.fn(),
      runServerAction: vi.fn(),
      unstableRethrow: vi.fn((error: unknown) => {
        if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
      }),
      ApiFailure,
    };
  });

vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to) as unknown,
  unstable_rethrow: (error: unknown) => {
    unstableRethrow(error);
  },
}));
vi.mock('next/cache', () => ({
  refresh: () => {
    refresh();
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
  apiPatch: (path: string, body: Record<string, unknown>, key: string) => apiPatch(path, body, key),
}));
// The real runServerAction validates the form and maps a refusal to an ActionResult; this stand-in
// does the same, and lets any other error (a redirect) propagate as the real one does.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./chart-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0c000000-0000-4000-8000-000000000001';
const PARENT = '0c000000-0000-4000-8000-000000000002';
const RECORD = `/accounting/accounts/${ID}`;
const PATH = `/api/v1/accounting/gl-accounts/${ID}`;

const WIRE_ACCOUNT = {
  id: ID,
  code: '1000',
  name: 'Cash',
  account_class: 'ASSET',
  usage: 'POSTABLE',
  status: 'DRAFT',
  normal_balance: 'DEBIT',
  parent_account_id: null,
  description: null,
  is_contra_account: false,
  manual_posting_allowed: false,
  is_control_account: false,
  control_subledger_kind: null,
  currency_code: 'KES',
  designation: null,
  balance_watch: null,
  is_monetary: true,
  status_reason: null,
  row_version: 0,
  created_by: null,
  submitted_by: null,
  approved_by: null,
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const CREATE_FIELDS = {
  idempotencyKey: KEY,
  code: '1000',
  name: ' Cash ',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  parentAccountId: '',
  description: '',
  controlSubledgerKind: '',
  currencyCode: '',
  designation: '',
  balanceWatch: '',
};

describe('chart actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mirrors the real runServerAction for this file's purposes: field validation first, then the
    // write; a backend refusal becomes a failure carrying its code; anything else propagates.
    runServerAction.mockImplementation(
      async (schema: z.ZodType, formData: FormData, run: (input: unknown) => Promise<unknown>) => {
        const parsed = schema.safeParse(Object.fromEntries(formData));
        if (!parsed.success) {
          const fieldErrors: Record<string, string> = {};
          for (const issue of parsed.error.issues) {
            fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
          }
          return {
            ok: false,
            formError: 'Check the highlighted fields and try again.',
            fieldErrors,
            code: 'validation_failed',
            requestId: null,
          };
        }
        try {
          await run(parsed.data);
        } catch (error) {
          if (error instanceof ApiFailure) {
            return {
              ok: false,
              formError: 'generic',
              fieldErrors: {},
              code: error.code,
              requestId: 'req-1',
            };
          }
          throw error;
        }
        return { ok: true };
      },
    );
  });

  describe('createAccountAction', () => {
    it('posts the snake_case body with the supplied key, nulls for blanks, and redirects to the record', async () => {
      apiPost.mockResolvedValueOnce(WIRE_ACCOUNT);

      await expect(
        actions.createAccountAction(null, form({ ...CREATE_FIELDS, description: '   ' })),
      ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);

      expect(apiPost).toHaveBeenCalledWith(
        '/api/v1/accounting/gl-accounts',
        {
          code: '1000',
          name: 'Cash',
          account_class: 'ASSET',
          usage: 'POSTABLE',
          parent_account_id: null,
          description: null,
          is_contra_account: false,
          manual_posting_allowed: false,
          is_control_account: false,
          control_subledger_kind: null,
          designation: null,
          balance_watch: null,
        },
        KEY,
      );
    });

    it('sends the parent, currency, designation and monetary flag when they are set', async () => {
      apiPost.mockResolvedValueOnce(WIRE_ACCOUNT);

      await expect(
        actions.createAccountAction(
          null,
          form({
            ...CREATE_FIELDS,
            parentAccountId: PARENT,
            currencyCode: 'USD',
            designation: 'FX_ROUNDING',
            balanceWatch: 'CLEARING',
            isMonetary: 'false',
            manualPostingAllowed: 'on',
          }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);

      expect(apiPost.mock.lastCall?.[1]).toMatchObject({
        parent_account_id: PARENT,
        currency_code: 'USD',
        designation: 'FX_ROUNDING',
        balance_watch: 'CLEARING',
        is_monetary: false,
        manual_posting_allowed: true,
      });
    });

    it('maps a duplicate code to a code field error, with or without the accounting prefix', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_duplicate_code'));
      const prefixed = await actions.createAccountAction(null, form(CREATE_FIELDS));
      expect(prefixed).toMatchObject({
        ok: false,
        fieldErrors: { code: 'That account code is already in use.' },
      });

      apiPost.mockRejectedValueOnce(new ApiFailure('gl_account_duplicate_code'));
      const bare = await actions.createAccountAction(null, form(CREATE_FIELDS));
      expect(bare).toMatchObject({
        ok: false,
        fieldErrors: { code: 'That account code is already in use.' },
      });
    });

    it('names a currency the platform cannot settle in against the currency field', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.currency_invalid'));
      const result = await actions.createAccountAction(
        null,
        form({ ...CREATE_FIELDS, currencyCode: 'XXX' }),
      );
      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { currencyCode: expect.stringContaining("can't settle") as unknown },
      });
    });

    it('returns the safe failure, not a raw message, for an unknown refusal', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('something.unexpected'));
      const result = await actions.createAccountAction(null, form(CREATE_FIELDS));
      expect(result).toMatchObject({
        ok: false,
        formError: 'generic',
        code: 'something.unexpected',
      });
    });

    it('rejects a blank code before any write', async () => {
      const result = await actions.createAccountAction(null, form({ ...CREATE_FIELDS, code: '' }));
      expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
      expect(apiPost).not.toHaveBeenCalled();
    });
  });

  describe('updateAccountAction', () => {
    it('patches only the fields sent, with blanks cleared to null, and redirects to the record', async () => {
      await expect(
        actions.updateAccountAction(
          ID,
          null,
          form({
            idempotencyKey: KEY,
            name: 'Cash at bank',
            description: '',
            parentAccountId: '',
          }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);

      expect(apiPatch).toHaveBeenCalledWith(
        PATH,
        { name: 'Cash at bank', description: null, parent_account_id: null },
        KEY,
      );
      expect(refresh).toHaveBeenCalled();
    });

    it('sends a changed boolean as its value, and an unsent one not at all', async () => {
      await expect(
        actions.updateAccountAction(
          ID,
          null,
          form({ idempotencyKey: KEY, isMonetary: 'false', name: 'Cash' }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);

      expect(apiPatch.mock.lastCall?.[1]).toEqual({ is_monetary: false, name: 'Cash' });
    });

    it('refuses a blank currency: the platform cannot clear it', async () => {
      const result = await actions.updateAccountAction(
        ID,
        null,
        form({ idempotencyKey: KEY, currencyCode: '' }),
      );
      expect(result).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { currencyCode: expect.stringContaining('three-letter') as unknown },
      });
      expect(apiPatch).not.toHaveBeenCalled();
    });

    it('sends no write for a save that changed nothing, and still returns to the record', async () => {
      await expect(
        actions.updateAccountAction(ID, null, form({ idempotencyKey: KEY })),
      ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);
      expect(apiPatch).not.toHaveBeenCalled();
    });

    it('names a stale account, and a parent that has posted lines', async () => {
      apiPatch.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_stale'));
      expect(
        await actions.updateAccountAction(ID, null, form({ idempotencyKey: KEY, name: 'Cash' })),
      ).toMatchObject({
        ok: false,
        formError: 'This account changed while you were editing it. Refresh and check.',
      });

      apiPatch.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_position_frozen'));
      expect(
        await actions.updateAccountAction(ID, null, form({ idempotencyKey: KEY, name: 'Cash' })),
      ).toMatchObject({
        ok: false,
        formError:
          "This account has a posted position, so its parent can't move. Refresh and check.",
      });
    });
  });

  describe('transitionAccountAction', () => {
    it.each(['../../manual-journals/x/approve', 'edit', 'toString', ''])(
      'sends nothing for a forged action %j',
      async (forged) => {
        const result = await actions.transitionAccountAction(
          ID,
          forged as never,
          null,
          form({ idempotencyKey: KEY, reason: 'Checked against the policy' }),
        );
        expect(apiPost).not.toHaveBeenCalled();
        expect(result.ok).toBe(false);
      },
    );

    it('posts submit with an empty body when no reason is given', async () => {
      await expect(
        actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledWith(`${PATH}/submit`, {}, KEY);
    });

    it('carries only the reason in an approve body', async () => {
      await actions.transitionAccountAction(
        ID,
        'approve',
        null,
        form({ idempotencyKey: KEY, reason: 'Checked against the chart policy' }),
      );
      expect(apiPost).toHaveBeenCalledWith(
        `${PATH}/approve`,
        { reason: 'Checked against the chart policy' },
        KEY,
      );
    });

    it('requires a reason to reject, deactivate and cancel, and posts cancel to /cancel', async () => {
      for (const action of ['reject', 'deactivate', 'cancel'] as const) {
        const result = await actions.transitionAccountAction(
          ID,
          action,
          null,
          form({ idempotencyKey: KEY, reason: ' ' }),
        );
        expect(result).toMatchObject({
          ok: false,
          fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
        });
      }
      expect(apiPost).not.toHaveBeenCalled();

      await actions.transitionAccountAction(
        ID,
        'cancel',
        null,
        form({ idempotencyKey: KEY, reason: 'Opened in error' }),
      );
      expect(apiPost).toHaveBeenCalledWith(`${PATH}/cancel`, { reason: 'Opened in error' }, KEY);
    });

    it('names a self-approval as a non-destructive failure that does not touch the reason', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_self_approval'));
      const result = await actions.transitionAccountAction(
        ID,
        'approve',
        null,
        form({ idempotencyKey: KEY, reason: 'Looks right' }),
      );
      expect(result).toEqual({
        ok: false,
        formError: "You can't approve an account you submitted.",
        fieldErrors: {},
        code: 'accounting.gl_account_self_approval',
        requestId: 'req-1',
      });
    });

    it('names each deactivation refusal, including the one a shared FX account gives', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_has_children'));
      expect(
        await actions.transitionAccountAction(
          ID,
          'deactivate',
          null,
          form({ idempotencyKey: KEY, reason: 'Retiring it' }),
        ),
      ).toMatchObject({
        formError: 'This account has child accounts. Move or deactivate them first.',
      });

      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fx_rounding_account_in_use'));
      expect(
        await actions.transitionAccountAction(
          ID,
          'deactivate',
          null,
          form({ idempotencyKey: KEY, reason: 'Retiring it' }),
        ),
      ).toMatchObject({
        formError: 'This is the FX rounding account. Choose another first.',
      });
    });

    it.each([
      [
        'fx_realised_account_in_use',
        "This is the realised FX account, so it can't be deactivated.",
      ],
      [
        'retained_earnings_account_in_use',
        "This is the retained earnings account, so it can't be deactivated.",
      ],
      [
        'statutory_reserve_account_in_use',
        "This is the statutory reserve account, so it can't be deactivated.",
      ],
      [
        'inter_branch_account_in_use',
        "This is the inter-branch account, so it can't be deactivated.",
      ],
      [
        'receipts_clearing_account_in_use',
        "This is the receipts clearing account, so it can't be deactivated.",
      ],
      [
        'payouts_clearing_account_in_use',
        "This is the payouts clearing account, so it can't be deactivated.",
      ],
      [
        'cash_over_short_account_in_use',
        "This is the cash over and short account, so it can't be deactivated.",
      ],
      [
        'gl_account_referenced_by_mapping_set',
        'An approved account mapping set uses this account.',
      ],
    ])('names a deactivation refused with accounting.%s', async (code, formError) => {
      apiPost.mockRejectedValueOnce(new ApiFailure(`accounting.${code}`));
      expect(
        await actions.transitionAccountAction(
          ID,
          'deactivate',
          null,
          form({ idempotencyKey: KEY, reason: 'Retiring it' }),
        ),
      ).toMatchObject({ formError });
    });

    it('explains a non-author submit without echoing the backend text', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_not_the_maker'));
      expect(
        await actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      ).toMatchObject({ formError: "Only the account's author can submit it." });
    });

    it('forwards the same key on a retry, so the platform replays rather than repeats the change', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.gl_account_concurrent_change'));
      await actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY }));
      apiPost.mockResolvedValueOnce(WIRE_ACCOUNT);
      await actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY }));

      expect(apiPost).toHaveBeenCalledTimes(2);
      expect(apiPost.mock.calls[0]?.[2]).toBe(KEY);
      expect(apiPost.mock.calls[1]?.[2]).toBe(KEY);
    });
  });

  describe('reducer guard (AGENTS.md)', () => {
    it('lets a redirect propagate, having offered it to unstable_rethrow first', async () => {
      runServerAction.mockRejectedValueOnce(new Error('NEXT_REDIRECT:/login'));
      await expect(
        actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      ).rejects.toThrow('NEXT_REDIRECT:/login');
      expect(unstableRethrow).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'NEXT_REDIRECT:/login' }),
      );
    });

    it('turns an unexpected error into a safe failure, never a thrown page error', async () => {
      runServerAction.mockRejectedValueOnce(new Error('socket hang up'));
      await expect(
        actions.transitionAccountAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      ).resolves.toMatchObject({ ok: false, code: null });
    });
  });
});
