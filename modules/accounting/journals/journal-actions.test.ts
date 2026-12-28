import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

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
const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
// The real runServerAction validates the form and maps a refusal to an ActionResult; this stand-in
// does the same, and lets any other error (a redirect) propagate as the real one does.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./journal-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0d000000-0000-4000-8000-000000000001';
const CASH = '0c000000-0000-4000-8000-000000000001';
const REVENUE = '0c000000-0000-4000-8000-000000000002';
const COLLECTION = '/api/v1/accounting/manual-journals';
const PATH = `${COLLECTION}/${ID}`;
const RECORD = `/accounting/manual-journals/${ID}`;

const WIRE_SUMMARY = {
  id: ID,
  status: 'DRAFT',
  title: 'Accrue rent',
  narrative: 'Accrue September rent',
  external_reference: null,
  branch_id: null,
  transaction_date: null,
  value_date: null,
  posting_date: null,
  status_reason: null,
  journal_entry_id: null,
  row_version: 1,
  created_by: null,
  submitted_by: null,
  approved_by: null,
};

const LINES = [
  {
    side: 'DEBIT',
    accountId: CASH,
    amount: '100.00',
    currencyCode: 'KES',
    narrative: '',
    rate: '',
    functionalAmount: '',
  },
  {
    side: 'CREDIT',
    accountId: REVENUE,
    amount: '100.00',
    currencyCode: 'KES',
    narrative: '',
    rate: '',
    functionalAmount: '',
  },
];

const WIRE_LINES = [
  { side: 'DEBIT', account_id: CASH, amount: '100.00', currency_code: 'KES' },
  { side: 'CREDIT', account_id: REVENUE, amount: '100.00', currency_code: 'KES' },
];

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const HEADER = {
  idempotencyKey: KEY,
  title: ' Accrue rent ',
  narrative: 'Accrue September rent',
  externalReference: '',
  transactionDate: '2026-09-07',
  valueDate: '',
  postingDate: '2026-09-07',
};

const withLines = (fields: Record<string, string>, lines = LINES) => ({
  ...fields,
  linesJson: JSON.stringify(lines),
});

const failed = (result: ActionResult) => {
  if (result.ok) throw new Error('expected a failure');
  return result;
};

describe('journal actions', () => {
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

  describe('createManualJournalAction', () => {
    it('create posts the snake_case body with wire dates, without branch_id, and with the key', async () => {
      apiPost.mockResolvedValueOnce(WIRE_SUMMARY);
      const data = form(withLines({ ...HEADER }, LINES));

      await expect(actions.createManualJournalAction(null, data)).rejects.toThrow(
        `NEXT_REDIRECT:${RECORD}`,
      );

      expect(apiPost).toHaveBeenCalledWith(
        COLLECTION,
        {
          title: 'Accrue rent',
          narrative: 'Accrue September rent',
          transaction_date: '07-09-2026',
          posting_date: '07-09-2026',
          lines: WIRE_LINES,
        },
        KEY,
      );
      expect(apiPost.mock.calls[0]?.[1]).not.toHaveProperty('branch_id');
    });

    it('create omits blank optional keys and a line’s absent rate pair', async () => {
      apiPost.mockResolvedValueOnce(WIRE_SUMMARY);
      const data = form(withLines({ ...HEADER, transactionDate: '', postingDate: '' }, LINES));

      await expect(actions.createManualJournalAction(null, data)).rejects.toThrow('NEXT_REDIRECT');

      const body = apiPost.mock.calls[0]?.[1] ?? {};
      expect(body).not.toHaveProperty('external_reference');
      expect(body).not.toHaveProperty('transaction_date');
      expect(body).not.toHaveProperty('posting_date');
      expect(body).not.toHaveProperty('value_date');
      expect(body.lines).toEqual([
        expect.not.objectContaining({ functional_per_unit_rate: expect.anything() }),
        expect.not.objectContaining({ functional_amount: expect.anything() }),
      ]);
    });

    it('sends settles_at_carrying only on the flagged line', async () => {
      const lines = LINES.map((entry, index) => ({ ...entry, settlesAtCarrying: index === 0 }));
      await actions
        .createManualJournalAction(null, form(withLines(HEADER, lines)))
        .catch(() => undefined);
      expect(apiPost).toHaveBeenCalledWith(
        COLLECTION,
        expect.objectContaining({
          lines: [{ ...WIRE_LINES[0], settles_at_carrying: true }, WIRE_LINES[1]],
        }),
        KEY,
      );
    });

    it.each([
      ['settlement_not_reducing', /must be on a foreign-currency monetary account/],
      ['settlement_lines_not_combined', /Only one line per account/],
      ['fx_realised_account_missing', /Realised FX gain or loss designation/],
      ['retained_earnings_account_restricted', /retained earnings account/],
      ['statutory_reserve_account_restricted', /statutory reserve account/],
    ])('a 422 accounting.%s becomes a lines error', async (code, sentence) => {
      apiPost.mockRejectedValueOnce(new ApiFailure(`accounting.${code}`));
      const result = failed(await actions.createManualJournalAction(null, form(withLines(HEADER))));
      expect(result.fieldErrors.lines).toMatch(sentence);
    });

    it('a 422 accounting.unbalanced_posting becomes a lines error', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.unbalanced_posting'));
      const result = failed(
        await actions.createManualJournalAction(null, form(withLines({ ...HEADER }, LINES))),
      );
      expect(result.fieldErrors.lines).toBe('Debits and credits must be equal.');
      expect(result.formError).toBe('Check the highlighted fields and try again.');
    });
  });

  describe('amendManualJournalAction', () => {
    it('amend sends row_version, explicit nulls, the whole line set and no branch_id', async () => {
      apiPatch.mockResolvedValueOnce(WIRE_SUMMARY);
      const data = form(
        withLines(
          {
            ...HEADER,
            idempotencyKey: KEY,
            rowVersion: '3',
            externalReference: '',
            transactionDate: '',
            valueDate: '2026-09-08',
            postingDate: '',
          },
          LINES,
        ),
      );

      await expect(actions.amendManualJournalAction(ID, null, data)).rejects.toThrow(
        `NEXT_REDIRECT:${RECORD}`,
      );

      expect(apiPatch).toHaveBeenCalledWith(
        PATH,
        {
          row_version: 3,
          title: 'Accrue rent',
          narrative: 'Accrue September rent',
          external_reference: null,
          transaction_date: null,
          value_date: '08-09-2026',
          posting_date: null,
          lines: WIRE_LINES,
        },
        KEY,
      );
      expect(apiPatch.mock.calls[0]?.[1]).not.toHaveProperty('branch_id');
      expect(refresh).toHaveBeenCalled();
    });

    it('a 409 accounting.manual_journal_stale is named and keeps the key on the retry', async () => {
      apiPatch.mockRejectedValueOnce(new ApiFailure('accounting.manual_journal_stale'));
      const data = form(withLines({ ...HEADER, rowVersion: '3' }, LINES));

      const first = failed(await actions.amendManualJournalAction(ID, null, data));
      expect(first.formError).toBe(
        'Someone changed this draft after you opened it. Reload it and make your changes again.',
      );

      apiPatch.mockRejectedValueOnce(new ApiFailure('accounting.manual_journal_stale'));
      await actions.amendManualJournalAction(ID, first, data);
      expect(apiPatch.mock.calls.map((call) => call[2])).toEqual([KEY, KEY]);
    });
  });

  describe('journalTransitionAction', () => {
    it('submit posts {} to /manual-journals/{id}/submit', async () => {
      const result = await actions.journalTransitionAction(
        ID,
        'submit',
        null,
        form({ idempotencyKey: KEY }),
      );
      expect(result).toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledWith(`${PATH}/submit`, {}, KEY);
    });

    it.each([
      [
        'submit',
        'exchange_rate_outside_tolerance',
        ['exchange_rate.view'],
        "A line's exchange rate is too far from the approved rate for its currency. Edit the draft to correct the rate. If the approved rate is wrong, propose a correction under Exchange rates.",
      ],
      [
        'approve',
        'exchange_rate_outside_tolerance',
        [],
        "A line's exchange rate is too far from the approved rate for its currency. Reject the journal so its maker can correct the rate. If the approved rate looks wrong, ask someone who manages exchange rates.",
      ],
      [
        'submit',
        'exchange_rate_reference_missing',
        ['exchange_rate.view'],
        "There is no approved daily rate recent enough to check a line's exchange rate against. Get one approved under Exchange rates, then try again.",
      ],
      [
        'approve',
        'exchange_rate_reference_missing',
        [],
        "There is no approved daily rate recent enough to check a line's exchange rate against. Ask someone who manages exchange rates to add one, then try again.",
      ],
    ] as const)(
      '%s’s %s says where to fix it, by what the caller can see',
      async (action, code, codes, message) => {
        getCurrentContextProfile.mockResolvedValue({
          kind: 'resolved',
          profile: {
            permissions: [...codes],
            permission_scopes: codes.map((held) => ({ code: held, scope: 'TENANT' })),
          },
        });
        apiPost.mockRejectedValueOnce(new ApiFailure(`accounting.${code}`));
        const result = failed(
          await actions.journalTransitionAction(ID, action, null, form({ idempotencyKey: KEY })),
        );
        expect(result.formError).toBe(message);
      },
    );

    it('a refusal about the lines is the dialog’s own message, since it marks no line', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.unbalanced_posting'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toBe('Debits and credits must be equal.');
    });

    it('approve’s 403 accounting.manual_journal_self_approval is named', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.manual_journal_self_approval'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'approve', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toBe(
        'You created or submitted this journal, so a different person must approve it.',
      );
    });

    it('approve’s 403 accounting.authority_limit_exceeded is named, with no amount', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.authority_limit_exceeded'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'approve', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toBe('This amount is above your authority limit.');
      expect(result.formError).not.toMatch(/\d/);
    });

    it('approve’s 403 accounting.manual_journal_branch_mismatch is named', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.manual_journal_branch_mismatch'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'approve', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toBe(
        'This journal belongs to a branch. Select that branch, then approve it.',
      );
    });

    it('approve’s bare 403 forbidden is not read as the prior-period refusal', async () => {
      // The route's @PreAuthorize and the break-glass refusal both answer the bare code, so the
      // wire cannot tell them apart: the sentence names neither the prior-period permission nor
      // any other cause.
      apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'approve', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toBe("You don't have permission to approve this journal.");
      expect(result.formError).not.toContain('prior-period');
    });

    it('approve’s 409 accounting.posting_retries_exhausted is named as retryable', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.posting_retries_exhausted'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'approve', null, form({ idempotencyKey: KEY })),
      );
      expect(result.formError).toContain('safe to retry');
    });

    it('reject without a reason fails locally on reason, with no request', async () => {
      const result = failed(
        await actions.journalTransitionAction(
          ID,
          'reject',
          null,
          form({ idempotencyKey: KEY, reason: '' }),
        ),
      );
      expect(result.fieldErrors.reason).toBe('Give a reason of at least 3 characters.');
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('cancel-stranded posts to /cancel-stranded with its reason', async () => {
      await actions.journalTransitionAction(
        ID,
        'cancelStranded',
        null,
        form({ idempotencyKey: KEY, reason: 'Duplicate draft' }),
      );
      expect(apiPost).toHaveBeenCalledWith(
        `${PATH}/cancel-stranded`,
        { reason: 'Duplicate draft' },
        KEY,
      );
    });

    it('an unknown action is refused with no request', async () => {
      const result = failed(
        await actions.journalTransitionAction(
          ID,
          'delete' as unknown as 'submit',
          null,
          form({ idempotencyKey: KEY }),
        ),
      );
      expect(result.ok).toBe(false);
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('a malformed journal id is refused with no request', async () => {
      const result = failed(
        await actions.journalTransitionAction(
          '../../admin',
          'submit',
          null,
          form({ idempotencyKey: KEY }),
        ),
      );
      expect(result.code).toBe('validation_failed');
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('a thrown redirect is rethrown, anything else becomes the safe failure', async () => {
      runServerAction.mockRejectedValueOnce(new Error('NEXT_REDIRECT:/login'));
      await expect(
        actions.journalTransitionAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      ).rejects.toThrow('NEXT_REDIRECT:/login');

      runServerAction.mockRejectedValueOnce(new Error('socket hang up'));
      const result = failed(
        await actions.journalTransitionAction(ID, 'submit', null, form({ idempotencyKey: KEY })),
      );
      expect(result.code).toBeNull();
      expect(result.formError).toBe('Something went wrong. Try again in a moment.');
    });
  });
});
