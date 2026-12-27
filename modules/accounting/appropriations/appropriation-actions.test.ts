import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '@/lib/api/action-result';
import { APPROPRIATION_ID, appropriation, appropriationWire } from './appropriation-fixtures';
import { appropriationBody, formValuesOf } from './appropriation-form-schema';

const { apiPost, apiPut, readAppropriation, redirect, rethrow } = vi.hoisted(() => ({
  apiPut: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  redirect: vi.fn<(path: string) => void>(),
  rethrow: vi.fn<(error: unknown) => void>(),
  apiPost: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  readAppropriation: vi.fn<(id: string) => Promise<unknown>>(),
}));
vi.mock('next/navigation', () => ({ redirect, unstable_rethrow: rethrow }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost, apiPut }));
vi.mock('./appropriation-service', () => ({
  APPROPRIATIONS: '/api/v1/accounting/surplus-appropriations',
  readAppropriation,
}));
// The real one reads the request; this keeps its contract: validate, run, and turn a refusal into
// a failure with its code.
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
const { amendAppropriationAction, appropriationTransitionAction, createAppropriationAction } =
  await import('./appropriation-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const PATH = `/api/v1/accounting/surplus-appropriations/${APPROPRIATION_ID}`;

function form(values: Record<string, string> = {}): FormData {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, rowVersion: '3', ...values }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}
type Action = Parameters<typeof appropriationTransitionAction>[1];
const act = (action: Action, values?: Record<string, string>) =>
  appropriationTransitionAction(APPROPRIATION_ID, action, null, form(values));
function failed(result: ActionResult) {
  if (result.ok) throw new Error('expected a failure');
  return result;
}

describe('appropriationTransitionAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiPost.mockResolvedValue({});
    readAppropriation.mockResolvedValue(appropriation());
  });

  it('submits with no reason, after checking the version', async () => {
    expect((await act('submit', { reason: 'ignored' })).ok).toBe(true);
    expect(apiPost).toHaveBeenCalledWith(`${PATH}/submit`, {}, KEY);
  });

  it('will not judge a version the page did not show', async () => {
    readAppropriation.mockResolvedValue(
      appropriation({ status: 'PENDING_APPROVAL', rowVersion: 5 }),
    );
    expect(failed(await act('approve')).formError).toMatch(/changed after you opened it/);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('lets the platform answer once it has moved on, so a retry replays', async () => {
    readAppropriation.mockResolvedValue(appropriation({ status: 'POSTED', rowVersion: 5 }));
    expect((await act('approve', { reason: 'Agreed' })).ok).toBe(true);
    expect(apiPost).toHaveBeenCalledWith(`${PATH}/approve`, { reason: 'Agreed' }, KEY);
  });

  it('needs a reason to reject or reverse', async () => {
    for (const action of ['reject', 'reverse'] as const) {
      failed(await act(action, { reason: ' ' }));
    }
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('sends a reversal date only when one was given', async () => {
    await act('reverse', { reason: 'Wrong amount', postingDate: '' });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/reverse`, { reason: 'Wrong amount' }, KEY);
    await act('reject', { reason: 'Wrong amount', postingDate: '2026-04-02' });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/reject`, { reason: 'Wrong amount' }, KEY);
    await act('reverse', { reason: 'Wrong amount', postingDate: '2026-04-02' });
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/reverse`,
      { reason: 'Wrong amount', posting_date: '02-04-2026' },
      KEY,
    );
  });

  it.each([
    ['submit', 'regulatory.parameter_missing', /doesn't hold the minimum reserve transfer yet/],
    ['submit', 'accounting.reserve_transfer_below_minimum', /below the minimum/],
    ['approve', 'accounting.appropriation_surplus_changed', /surplus changed after/],
    ['approve', 'accounting.appropriation_self_approval', /someone else must decide/],
    ['reverse', 'accounting.appropriation_self_reversal', /someone else must reverse/],
    ['reverse', 'accounting.appropriation_has_dividend', /Cancel or reverse the dividend first/],
  ] as const)('names %s refused with %s', async (action, code, sentence) => {
    apiPost.mockRejectedValue(new BackendApiError(409, { code }));
    expect(failed(await act(action, { reason: 'A reason' })).formError).toMatch(sentence);
  });

  it('puts a reversal date refusal on its field', async () => {
    apiPost.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.reversal_date_before_original' }),
    );
    expect(
      failed(await act('reverse', { reason: 'A reason', postingDate: '2026-01-01' })).fieldErrors
        .postingDate,
    ).toMatch(/before the journal it reverses/);
  });

  it('lets a redirect through', async () => {
    const redirect = new Error('NEXT_REDIRECT');
    apiPost.mockRejectedValue(redirect);
    rethrow.mockImplementationOnce((error) => {
      throw error;
    });
    await expect(act('cancel')).rejects.toBe(redirect);
  });

  it('sends no verb it does not know, and hides an unexpected error', async () => {
    failed(await act('delete' as Action));
    expect(apiPost).not.toHaveBeenCalled();
    apiPost.mockRejectedValue(new Error('boom'));
    expect(failed(await act('cancel')).formError).not.toContain('boom');
  });
});

describe('creating and changing a draft', () => {
  const values = formValuesOf(appropriation());
  const saving = (value: unknown = values) => form({ valuesJson: JSON.stringify(value) });

  beforeEach(() => {
    vi.clearAllMocks();
    apiPost.mockResolvedValue(appropriationWire());
    apiPut.mockResolvedValue(appropriationWire());
  });

  it('creates the draft and opens it', async () => {
    await createAppropriationAction(null, saving());
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/accounting/surplus-appropriations',
      appropriationBody(values),
      KEY,
    );
    expect(redirect).toHaveBeenCalledWith(`/accounting/appropriations/${APPROPRIATION_ID}`);
  });

  it('replaces the whole draft at the version the form was opened with', async () => {
    await amendAppropriationAction(APPROPRIATION_ID, null, saving());
    expect(apiPut).toHaveBeenCalledWith(
      PATH,
      { row_version: 3, ...appropriationBody(values) },
      KEY,
    );
    expect(redirect).toHaveBeenCalledWith(`/accounting/appropriations/${APPROPRIATION_ID}`);
  });

  it('sends nothing for a form or an id that is not valid', async () => {
    failed(await createAppropriationAction(null, form({ valuesJson: 'nonsense' })));
    failed(await createAppropriationAction(null, saving({ ...values, agmDate: '2025-01-01' })));
    failed(await amendAppropriationAction('../users', null, saving()));
    expect(apiPost).not.toHaveBeenCalled();
    expect(apiPut).not.toHaveBeenCalled();
  });

  it.each([
    ['appropriation_year_not_closed', 'yearEndDate'],
    ['appropriation_dates_invalid', 'agmDate'],
    ['appropriation_surplus_not_in_ledger', 'surplusSource'],
    ['appropriation_declared_surplus_not_allowed', 'surplusSource'],
    ['statutory_reserve_account_missing', 'statutoryReserveAmount'],
    ['appropriation_narrative_too_long', 'narrative'],
  ])('puts %s on its field', async (code, field) => {
    apiPost.mockRejectedValue(new BackendApiError(409, { code: `accounting.${code}` }));
    expect(failed(await createAppropriationAction(null, saving())).fieldErrors).toHaveProperty(
      field,
    );
  });

  it('says so when someone saved it first', async () => {
    apiPut.mockRejectedValue(new BackendApiError(409, { code: 'accounting.appropriation_stale' }));
    expect(
      failed(await amendAppropriationAction(APPROPRIATION_ID, null, saving())).formError,
    ).toMatch(/changed after you opened it/);
  });
});
