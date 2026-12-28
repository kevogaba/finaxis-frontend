import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

const { apiPost, getCurrentContextProfile, runServerAction, unstableRethrow, ApiFailure } =
  vi.hoisted(() => {
    /** A backend refusal as the real runServerAction reads it: its problem code. */
    class ApiFailure extends Error {
      constructor(readonly code: string) {
        super('backend refused');
      }
    }
    return {
      apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
        Promise.resolve<unknown>(WIRE_REVERSAL_RESPONSE),
      ),
      getCurrentContextProfile: vi.fn(),
      runServerAction: vi.fn(),
      unstableRethrow: vi.fn((error: unknown) => {
        if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
      }),
      ApiFailure,
    };
  });

vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
  unstable_rethrow: (error: unknown) => {
    unstableRethrow(error);
  },
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// The real runServerAction validates the form and maps a refusal to an ActionResult; this stand-in
// does the same, and lets any other error (a redirect) propagate as the real one does.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./reversal-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0d000000-0000-4000-8000-000000000001';
const REVERSAL_ID = '0d000000-0000-4000-8000-000000000002';
const CASH = '0c000000-0000-4000-8000-000000000001';
const REVENUE = '0c000000-0000-4000-8000-000000000002';
const PATH = `/api/v1/accounting/journals/${ID}/reversal`;

const WIRE_LINE = (side: string, accountId: string) => ({
  line_number: side === 'DEBIT' ? 1 : 2,
  account_id: accountId,
  account_code: '1000',
  account_name: 'Cash',
  side,
  amount: '100.00',
  currency_code: 'KES',
  functional_amount: '100.00',
  functional_currency_code: 'KES',
  functional_per_unit_rate: '1',
  narrative: null,
  subledger_reference: null,
  source_module: 'accounting',
});

const WIRE_REVERSAL_RESPONSE = {
  reversal: {
    id: REVERSAL_ID,
    entry_number: '1031',
    entry_type: 'REVERSAL',
    branch_id: null,
    fiscal_period_id: '0e000000-0000-4000-8000-000000000001',
    posting_date: '07-09-2026',
    business_date: '07-09-2026',
    currency_code: 'KES',
    functional_currency_code: 'KES',
    total_functional_amount: '100.00',
    line_count: 2,
    narrative: 'Posted to the wrong account',
    reverses_journal_entry_id: ID,
    reversed_by_journal_entry_id: null,
    posting_journals: null,
    reversed_only_by: null,
    posted_at: '2026-09-07T10:00:00Z',
    posted_by: null,
    prepared_by: null,
    submitted_by: null,
    lines: [WIRE_LINE('CREDIT', CASH), WIRE_LINE('DEBIT', REVENUE)],
  },
  reversed_journal_entry_id: ID,
  replayed: false,
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const BASE = { idempotencyKey: KEY, reason: 'Posted to the wrong account' };

const failed = (result: ActionResult) => {
  if (result.ok) throw new Error('expected a failure');
  return result;
};

const BRANCH_ID = '0f000000-0000-4000-8000-000000000001';

/** The session a refused reversal is explained from: these codes tenant-wide, one branch selected. */
const session = (codes: readonly string[], branchPermissions: Record<string, string[]> = {}) => ({
  kind: 'resolved',
  context: { branch: { id: BRANCH_ID } },
  profile: {
    permissions: codes,
    permission_scopes: [
      ...codes.map((code) => ({ code, scope: 'TENANT' })),
      ...Object.entries(branchPermissions).map(([code, branchIds]) => ({
        code,
        scope: 'BRANCH',
        branch_ids: branchIds,
      })),
    ],
  },
});

const REVERSER = ['journal.view', 'journal.reverse'];
const INTER_BRANCH =
  'This posting covers more than one branch, so reversing it also needs the permission to post between branches. Ask someone who has it to reverse this journal.';
const NO_LONGER =
  'You no longer have permission to reverse journals. Refresh to check your access.';

describe('reverseJournalAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentContextProfile.mockResolvedValue({ kind: 'none' });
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

  it("posts { reason } to /api/v1/accounting/journals/{id}/reversal with the dialog's key", async () => {
    const result = await actions.reverseJournalAction(ID, null, form({ ...BASE }));
    expect(result).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(PATH, { reason: 'Posted to the wrong account' }, KEY);
  });

  it('sends posting_date as 15-08-2026 when a date was entered', async () => {
    await actions.reverseJournalAction(ID, null, form({ ...BASE, postingDate: '2026-08-15' }));
    expect(apiPost).toHaveBeenCalledWith(
      PATH,
      { reason: 'Posted to the wrong account', posting_date: '15-08-2026' },
      KEY,
    );
  });

  it('a blank reason fails locally on reason with no request', async () => {
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, reason: ' ' })),
    );
    expect(result.fieldErrors.reason).toBe('Give a reason of at least 3 characters.');
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('counts the reason in code points as the platform does: 500 emoji pass, 501 are refused', async () => {
    // A UTF-16 count would see 1000 units for 500 emoji and refuse them; the platform counts code
    // points (AccountingControls.boundReason), so 500 is the limit whatever the characters are.
    const atLimit = '\u{1F600}'.repeat(500);
    const over = '\u{1F600}'.repeat(501);
    expect(
      (await actions.reverseJournalAction(ID, null, form({ ...BASE, reason: atLimit }))).ok,
    ).toBe(true);
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, reason: over })),
    );
    expect(result.fieldErrors.reason).toBe('Keep the reason under 500 characters.');
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('a malformed journal id is refused with no request', async () => {
    const result = failed(
      await actions.reverseJournalAction('../../admin', null, form({ ...BASE })),
    );
    expect(result.ok).toBe(false);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('403 accounting.journal_self_reversal is named', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.journal_self_reversal'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.code).toBe('accounting.journal_self_reversal');
    expect(result.formError).toBe(
      'You posted or prepared this journal, so a different person must reverse it.',
    );
  });

  it.each([
    ['closing_journal_not_reversible', /year-end closing journal can't be reversed/],
    ['opening_journal_not_reversible', /Reverse the whole batch from Opening balances/],
    ['appropriation_journal_not_reversible', /Reverse the appropriation instead/],
    ['module_journal_not_reversible', /can only be reversed there/],
  ])('422 accounting.%s is named', async (code, sentence) => {
    apiPost.mockRejectedValueOnce(new ApiFailure(`accounting.${code}`));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toMatch(sentence);
  });

  it('403 accounting.authority_limit_exceeded is named, with no amount', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.authority_limit_exceeded'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.code).toBe('accounting.authority_limit_exceeded');
    expect(result.formError).toBe('This amount is above your authority limit.');
    expect(result.formError).not.toMatch(/\d/);
  });

  it('403 accounting.reversal_branch_mismatch is named', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.reversal_branch_mismatch'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(
      'This journal belongs to a branch. Select that branch, then reverse it.',
    );
  });

  it('403 forbidden with a date names the prior-period field', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, postingDate: '2026-08-15' })),
    );
    expect(result.fieldErrors.postingDate).toBe(
      "Dating a reversal before today's business date needs the prior-period permission. Leave the date blank to use today's.",
    );
  });

  it('403 forbidden without a date names the permission', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(
      'You no longer have permission to reverse journals. Refresh to check your access.',
    );
    expect(result.fieldErrors).toEqual({});
  });

  it('403 forbidden to someone who may still reverse names the inter-branch permission', async () => {
    getCurrentContextProfile.mockResolvedValue(session(REVERSER));
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(INTER_BRANCH);
    expect(result.fieldErrors).toEqual({});
  });

  it('403 forbidden with a date names the inter-branch permission when the date is allowed', async () => {
    getCurrentContextProfile.mockResolvedValue(session([...REVERSER, 'journal.post_prior_period']));
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, postingDate: '2026-08-15' })),
    );
    expect(result.formError).toBe(INTER_BRANCH);
    expect(result.fieldErrors).toEqual({});
  });

  it('403 forbidden with a date the caller may not use still names the date', async () => {
    getCurrentContextProfile.mockResolvedValue(session(REVERSER));
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, postingDate: '2026-08-15' })),
    );
    expect(result.fieldErrors.postingDate).toMatch(/needs the prior-period permission/);
  });

  it.each([
    ['no longer holds journal.reverse', session(['journal.view'])],
    [
      'holds the inter-branch permission organisation-wide',
      session([...REVERSER, 'journal.post_inter_branch']),
    ],
    [
      'holds the inter-branch permission at the selected branch',
      session(REVERSER, { 'journal.post_inter_branch': [BRANCH_ID] }),
    ],
  ])('403 forbidden keeps the general sentence when the caller %s', async (_case, selected) => {
    getCurrentContextProfile.mockResolvedValue(selected);
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(NO_LONGER);
  });

  it('403 forbidden keeps the general sentence when the access read fails', async () => {
    getCurrentContextProfile.mockRejectedValue(new Error('unreachable'));
    apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.code).toBe('forbidden');
    expect(result.formError).toBe(NO_LONGER);
  });

  it('409 accounting.fiscal_period_closed lands on postingDate', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_closed'));
    const result = failed(
      await actions.reverseJournalAction(ID, null, form({ ...BASE, postingDate: '2026-08-15' })),
    );
    expect(result.fieldErrors.postingDate).toBe(
      "This date's fiscal period is closed. Choose a date in an open period, or leave it blank.",
    );
  });

  it('409 accounting.posting_retries_exhausted is named as retryable', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.posting_retries_exhausted'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe("The ledger was busy. Try again; it's safe to retry.");
  });

  it('409 accounting.journal_already_reversed is named', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.journal_already_reversed'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(
      'This journal has already been reversed. Refresh to see its reversal.',
    );
  });

  it('422 accounting.account_not_postable is named', async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.account_not_postable'));
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe(
      "An account on this journal can't take postings now, so it can't be reversed until the account is active again.",
    );
  });

  it('a response that does not parse becomes the safe failure', async () => {
    apiPost.mockResolvedValueOnce({});
    const result = failed(await actions.reverseJournalAction(ID, null, form({ ...BASE })));
    expect(result.formError).toBe('Something went wrong. Try again in a moment.');
    expect(result.code).toBeNull();
  });

  it('a thrown redirect is rethrown', async () => {
    runServerAction.mockRejectedValueOnce(new Error('NEXT_REDIRECT:/login'));
    await expect(actions.reverseJournalAction(ID, null, form({ ...BASE }))).rejects.toThrow(
      'NEXT_REDIRECT:/login',
    );
  });
});
