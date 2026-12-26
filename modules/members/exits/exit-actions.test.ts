import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost, apiPostFile } = vi.hoisted(() => ({ apiPost: vi.fn(), apiPostFile: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost, apiPostFile }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const {
  addExitDocument,
  approveWithdrawal,
  completeExit,
  withdrawExit,
  recordExit,
  rejectWithdrawal,
  saveResolution,
  takeBackWithdrawal,
} = await import('./exit-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const EXIT = '1ee00000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const EXITS = `/api/v1/members/${MEMBER}/exits`;
const TAB = `NEXT_REDIRECT:/members/${MEMBER}/exits`;
const sent = (fields: Record<string, string>, values?: object) => {
  const formData = new FormData();
  const all = { idempotencyKey: KEY, memberId: MEMBER, rowVersion: '4', ...fields };
  for (const [name, value] of Object.entries(all)) formData.set(name, value);
  if (values) formData.set('values', JSON.stringify(values));
  return formData;
};
const blank = { kind: '', noticeGivenOn: '', resolutionReference: '' };
const refusal = (status: number, code: string) =>
  new BackendApiError(status, { code, requestId: 'req-1' });

beforeEach(() => {
  vi.resetAllMocks();
  apiPost.mockResolvedValue({});
  apiPostFile.mockResolvedValue({});
});

describe('recordExit', () => {
  it.each([
    [
      { ...blank, kind: 'VOLUNTARY', noticeGivenOn: '2026-12-01', resolutionReference: 'x' },
      { kind: 'VOLUNTARY', notice_given_on: '01-12-2026' },
    ],
    [{ ...blank, kind: 'DECEASED', noticeGivenOn: '2026-12-01' }, { kind: 'DECEASED' }],
    [
      { ...blank, kind: 'EXPELLED', resolutionReference: ' BR/2026/14 ' },
      { kind: 'EXPELLED', resolution_reference: 'BR/2026/14' },
    ],
    [{ ...blank, kind: 'EXPELLED' }, { kind: 'EXPELLED' }],
  ])('sends only what its kind has', async (values, body) => {
    await expect(recordExit(null, sent({}, values))).rejects.toThrow(TAB);
    expect(apiPost).toHaveBeenCalledWith(EXITS, { ...body, row_version: 4 }, KEY);
  });

  it('needs to know why they leave', async () => {
    expect(await recordExit(null, sent({}, blank))).toMatchObject({
      fieldErrors: { kind: 'Choose why they leave.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['member.exit_notice_date_invalid', 'noticeGivenOn'],
    ['member.exit_resolution_invalid', 'resolutionReference'],
    ['member.exit_kind_not_allowed', 'kind'],
  ])('takes %s to its field', async (code, field) => {
    apiPost.mockRejectedValue(refusal(422, code));
    const result = await recordExit(null, sent({}, { ...blank, kind: 'VOLUNTARY' }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { [field]: expect.any(String) } });
  });

  it('says what stands in the way', async () => {
    apiPost.mockRejectedValue(refusal(409, 'member.status_request_pending'));
    expect(await recordExit(null, sent({}, { ...blank, kind: 'DECEASED' }))).toMatchObject({
      formError: expect.stringMatching(/status change .* decided first/) as string,
    });
    apiPost.mockRejectedValue(refusal(409, 'member.bylaw_version_missing'));
    expect(await recordExit(null, sent({}, { ...blank, kind: 'VOLUNTARY' }))).toMatchObject({
      formError: expect.stringMatching(/^This exit can't be recorded yet: /) as string,
    });
  });
});

describe('the evidence', () => {
  it('sends a file as the body, for the version the page showed', async () => {
    const formData = sent({ exitId: EXIT, documentType: 'DEATH_RECORD' }, {});
    formData.set('file', new File(['%PDF'], 'record.pdf', { type: 'application/pdf' }));
    await expect(addExitDocument(null, formData)).rejects.toThrow(TAB);
    expect(apiPostFile).toHaveBeenCalledWith(
      `${EXITS}/${EXIT}/documents/DEATH_RECORD?row_version=4`,
      expect.any(File),
      KEY,
    );
  });

  it('refuses a file nobody can keep', async () => {
    const formData = sent({ exitId: EXIT, documentType: 'SIGNED_FORM' }, {});
    formData.set('file', new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(await addExitDocument(null, formData)).toMatchObject({
      fieldErrors: { file: 'Choose a JPEG, PNG or PDF file.' },
    });
  });

  it('keeps the resolution’s reference', async () => {
    const values = { resolutionReference: ' BR/2026/14 ' };
    await expect(saveResolution(null, sent({ exitId: EXIT }, values))).rejects.toThrow(TAB);
    expect(apiPost).toHaveBeenCalledWith(
      `${EXITS}/${EXIT}/resolution`,
      { row_version: 4, resolution_reference: 'BR/2026/14' },
      KEY,
    );
  });
});

describe('a withdrawal', () => {
  it.each([
    [withdrawExit, 'withdraw', { reason: 'They stay.' }],
    [rejectWithdrawal, 'withdrawal/reject', { reason: 'They left.' }],
    [approveWithdrawal, 'withdrawal/approve', {}],
    [takeBackWithdrawal, 'withdrawal/cancel', {}],
  ])('is sent with the exit’s version', async (act, path, body: Record<string, string>) => {
    expect(await act(null, sent({ exitId: EXIT, ...body }))).toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `${EXITS}/${EXIT}/${path}`,
      { row_version: 4, ...body },
      KEY,
    );
  });

  it('needs a reason, and names its refusals', async () => {
    expect(await withdrawExit(null, sent({ exitId: EXIT, reason: ' ' }))).toMatchObject({
      fieldErrors: { reason: expect.any(String) as string },
    });
    apiPost.mockRejectedValue(refusal(403, 'member.exit_checker_is_requester'));
    expect(await approveWithdrawal(null, sent({ exitId: EXIT }))).toMatchObject({
      formError: expect.stringMatching(/somebody else/) as string,
    });
  });
});

describe('completeExit', () => {
  it('names the version of the exit it completes', async () => {
    expect(await completeExit(null, sent({ exitId: EXIT }))).toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(`${EXITS}/${EXIT}/complete`, { row_version: 4 }, KEY);
  });

  it.each([
    [403, 'member.exit_checker_is_requester', /recorded this exit or its evidence/],
    [409, 'member.exit_withdrawal_pending', /has to be decided first/],
    [409, 'member.exit_notice_not_ended', /notice has not ended/],
    [409, 'member.exit_evidence_missing', /without its evidence/],
    [409, 'member.exit_not_cleared', /still has something open/],
    [409, 'member.change_pending', /See it under Changes/],
  ])('says what %s %s means here', async (status, code, message) => {
    apiPost.mockRejectedValue(refusal(status, code));
    expect(await completeExit(null, sent({ exitId: EXIT }))).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
  });
});
