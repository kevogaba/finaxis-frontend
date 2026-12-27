import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '@/lib/api/action-result';
import { BATCH_ID, CASH } from './opening-fixtures';
import type { OpeningTransition } from './opening-failures';

const { apiPatch, apiPost, apiPut, redirect } = vi.hoisted(() => ({
  apiPatch: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  apiPost: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  apiPut: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to) as unknown,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPatch, apiPost, apiPut }));
// The real one reads the request; this keeps its contract: validate, run, and turn a refusal into
// a failure with its code, letting a redirect through.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: { safeParse: (value: unknown) => { success: boolean; data?: unknown } },
    formData: FormData,
    run: (input: unknown) => Promise<void>,
  ): Promise<ActionResult> => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    const failure = (code: string | null) => ({
      ok: false as const,
      formError: 'generic',
      fieldErrors: {},
      code,
      requestId: null,
    });
    if (!parsed.success) return failure('invalid_input');
    try {
      await run(parsed.data);
      return { ok: true };
    } catch (error) {
      if (error instanceof BackendApiError) return failure(error.code);
      throw error;
    }
  },
}));

const { BackendApiError } = await import('@/auth/backend-api');
const actions = await import('./opening-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const COLLECTION = '/api/v1/accounting/opening-balances';
const PATH = `${COLLECTION}/${BATCH_ID}`;

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, rowVersion: '3', ...values }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}
const refuse = (code: string, rowProblems?: ConstructorParameters<typeof BackendApiError>[1]) =>
  new BackendApiError(409, { code: `accounting.${code}`, ...rowProblems });
function failed(result: ActionResult) {
  if (result.ok) throw new Error('expected a failure');
  return result;
}

const LINES = JSON.stringify([
  { account_id: CASH, currency: 'KES', side: 'DEBIT', amount: '100.00' },
]);
const CREATED = {
  id: BATCH_ID,
  opening_date: '31-08-2026',
  description: null,
  functional_currency_code: 'KES',
  status: 'DRAFT',
  status_reason: null,
  created_by: CASH,
  submitted_by: null,
  submitted_at: null,
  decided_by: null,
  decided_at: null,
  posting_request_id: null,
  reversed_by: null,
  reversed_at: null,
  reversal_posting_request_id: null,
  row_version: 0,
  journals: null,
  total_debit: null,
  total_credit: null,
  line_count: null,
};

describe('opening balance actions', () => {
  beforeEach(() => {
    [apiPatch, apiPost, apiPut].forEach((mock) => {
      mock.mockReset();
      mock.mockResolvedValue({});
    });
  });

  it('creates with only what was given, and goes to the record', async () => {
    apiPost.mockResolvedValueOnce(CREATED);
    await expect(
      actions.createOpeningBatchAction(null, form({ openingDate: '', description: '' })),
    ).rejects.toThrow(`NEXT_REDIRECT:/accounting/opening-balances/${BATCH_ID}`);
    expect(apiPost).toHaveBeenCalledWith(COLLECTION, {}, KEY);
  });

  it('names the date refusal on its field', async () => {
    apiPost.mockRejectedValueOnce(refuse('opening_date_not_before_business_date'));
    const result = failed(
      await actions.createOpeningBatchAction(
        null,
        form({ openingDate: '2026-09-07', description: '' }),
      ),
    );
    expect(apiPost.mock.calls[0]?.[1]).toEqual({ opening_date: '07-09-2026' });
    expect(result.fieldErrors.openingDate).toContain('before the organisation');
  });

  it.each([
    ['opening_batch_exists', /already has opening balances/],
    ['opening_after_first_journal', /Other journals have already been posted/],
    ['functional_currency_unavailable', /no functional currency/],
  ])('names %s when creating', async (code, sentence) => {
    apiPost.mockRejectedValueOnce(refuse(code));
    const result = failed(
      await actions.createOpeningBatchAction(null, form({ openingDate: '', description: '' })),
    );
    expect(result.formError).toMatch(sentence);
  });

  it('sends a blank description, because that is what clears it', async () => {
    await actions.amendOpeningBatchAction(
      BATCH_ID,
      null,
      form({ openingDate: '2026-08-31', description: ' ' }),
    );
    expect(apiPatch).toHaveBeenCalledWith(
      PATH,
      { row_version: 3, opening_date: '31-08-2026', description: '' },
      KEY,
    );
  });

  it('replaces the whole set under the version it was read with', async () => {
    await expect(
      actions.replaceOpeningLinesAction(BATCH_ID, null, form({ lines: LINES })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPut).toHaveBeenCalledWith(
      `${PATH}/lines`,
      { row_version: 3, lines: JSON.parse(LINES) as unknown },
      KEY,
    );
  });

  it('sends nothing for lines that are not lines', async () => {
    for (const lines of ['', '[]', '{"a":1}', '[{"amount":"1"}]']) {
      failed(await actions.replaceOpeningLinesAction(BATCH_ID, null, form({ lines })));
    }
    expect(apiPut).not.toHaveBeenCalled();
  });

  it('hands back the rows the platform refused', async () => {
    const rowProblems = { rows: [{ row: 1, code: 'branch_unknown' as const }], more: 0 };
    apiPut.mockRejectedValueOnce(refuse('opening_lines_invalid', { rowProblems }));
    const result = failed(
      await actions.replaceOpeningLinesAction(BATCH_ID, null, form({ lines: LINES })),
    );
    expect(result).toMatchObject({
      rowProblems,
      formError: expect.stringContaining('nothing was saved'),
    });
  });

  it('imports the text exactly as it was read', async () => {
    const csv = '\uFEFFaccount_code\r\n1000,,KES\n';
    await expect(
      actions.importOpeningLinesAction(BATCH_ID, null, form({ csv: JSON.stringify(csv) })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPost).toHaveBeenCalledWith(`${PATH}/import`, { row_version: 3, csv }, KEY);
  });

  it('sends no import that is empty, too long or not text', async () => {
    for (const csv of ['', '""', '7', JSON.stringify('x'.repeat(524_289))]) {
      failed(await actions.importOpeningLinesAction(BATCH_ID, null, form({ csv })));
    }
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['opening_import_invalid', /nothing was imported/],
    ['opening_batch_empty', /a header but no lines/],
    ['opening_batch_too_large', /2,000 lines/],
    ['opening_batch_stale', /changed after you opened/],
  ])('names the import refusal %s', async (code, sentence) => {
    apiPost.mockRejectedValueOnce(refuse(code));
    const result = failed(
      await actions.importOpeningLinesAction(BATCH_ID, null, form({ csv: '"a"' })),
    );
    expect(result.formError).toMatch(sentence);
  });

  it('hands back the rows an import was refused for', async () => {
    const rowProblems = { rows: [{ row: 4, code: 'column_count' as const }], more: 2 };
    apiPost.mockRejectedValueOnce(refuse('opening_import_invalid', { rowProblems }));
    expect(
      failed(await actions.importOpeningLinesAction(BATCH_ID, null, form({ csv: '"a"' }))),
    ).toMatchObject({ rowProblems });
  });

  it('names the version the page showed when it submits, approves or rejects', async () => {
    const act = (action: OpeningTransition, reason: string) =>
      actions.openingTransitionAction(BATCH_ID, action, null, form({ reason }));
    expect((await act('submit', 'ignored')).ok).toBe(true);
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/submit`, { row_version: 3 }, KEY);
    await act('approve', '');
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/approve`, { row_version: 3 }, KEY);
    await act('reject', 'Check the cash');
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/reject`,
      { row_version: 3, reason: 'Check the cash' },
      KEY,
    );
    await act('withdraw', 'ignored');
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/withdraw`, { row_version: 3 }, KEY);
    await act('cancel', 'No longer needed');
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/cancel`, { reason: 'No longer needed' }, KEY);
  });

  it.each(['submit', 'withdraw', 'approve', 'reject'] as const)(
    'says a stale %s was refused',
    async (action) => {
      apiPost.mockRejectedValueOnce(refuse('opening_batch_stale'));
      const answer = await actions.openingTransitionAction(
        BATCH_ID,
        action,
        null,
        form({ reason: 'A reason' }),
      );
      expect(failed(answer).formError).toContain('changed after you opened this page');
    },
  );

  it('needs a reason to reject, reverse or cancel an abandoned draft', async () => {
    for (const action of ['reject', 'reverse', 'cancelStranded'] as const) {
      failed(await actions.openingTransitionAction(BATCH_ID, action, null, form({ reason: ' ' })));
    }
    expect(apiPost).not.toHaveBeenCalled();
    await actions.openingTransitionAction(
      BATCH_ID,
      'cancelStranded',
      null,
      form({ reason: ' They left ' }),
    );
    expect(apiPost).toHaveBeenCalledWith(`${PATH}/cancel-stranded`, { reason: 'They left' }, KEY);
  });

  it.each([
    ['submit', 'opening_batch_unbalanced', /must be equal/],
    ['submit', 'inter_branch_account_missing', /inter-branch designation/],
    ['submit', 'opening_subledger_detail_unavailable', /control account/],
    ['withdraw', 'opening_batch_transition_not_allowed', /no longer waiting for approval/],
    ['withdraw', 'opening_batch_not_the_maker', /prepared these/],
    ['approve', 'opening_batch_unbalanced', /You can reject the batch/],
    ['approve', 'opening_batch_self_approval', /someone else must decide/],
    ['reverse', 'opening_batch_self_reversal', /someone else must reverse/],
    ['reverse', 'opening_after_first_journal', /can't be reversed any more/],
  ] as const)('names the %s refusal %s', async (action, code, sentence) => {
    apiPost.mockRejectedValueOnce(refuse(code));
    const result = failed(
      await actions.openingTransitionAction(BATCH_ID, action, null, form({ reason: 'A reason' })),
    );
    expect(result.formError).toMatch(sentence);
  });

  it('turns an unexpected error into a safe failure', async () => {
    apiPost.mockRejectedValueOnce(new Error('ECONNRESET 10.0.0.1'));
    const result = failed(
      await actions.openingTransitionAction(BATCH_ID, 'cancel', null, form({})),
    );
    expect(result.formError).toBe('Something went wrong. Try again in a moment.');
  });
});
