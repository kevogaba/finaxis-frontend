import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { derivedKey } from '@/lib/api/derived-key';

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

const { addChangeFile, removeChangeFile } = await import('./change-file-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const CHANGE = '1ea00000-0000-4000-8000-000000000001';
const SCAN = '1e600000-0000-4000-8000-000000000002';
const KEY = '0f000000-0000-4000-8000-000000000001';
const CHANGES = `/api/v1/members/${MEMBER}/changes`;
const sent = (values: object, over: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    rowVersion: '4',
    ...(!over.changeId && { proposes: '1' }),
    values: JSON.stringify({ documentType: 'ID_SCAN', expiresOn: '', replaces: '', ...values }),
    ...over,
  })) {
    formData.set(name, value);
  }
  formData.set('file', new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' }));
  return formData;
};
const refusal = (status: number, code: string) =>
  new BackendApiError(status, { code, requestId: 'req-1' });

beforeEach(() => {
  vi.resetAllMocks();
  apiPost.mockResolvedValue({ id: CHANGE, row_version: 0 });
  apiPostFile.mockResolvedValue({ row_version: 5 });
});

describe('addChangeFile', () => {
  it('adds the file to the change, with what it takes the place of', async () => {
    const form = sent({ expiresOn: '2032-01-31', replaces: SCAN }, { changeId: CHANGE });
    await expect(addChangeFile(null, form)).rejects.toThrow(
      `NEXT_REDIRECT:/members/${MEMBER}/changes/${CHANGE}`,
    );
    expect(apiPostFile).toHaveBeenCalledWith(
      `${CHANGES}/${CHANGE}/documents/ID_SCAN?row_version=4&expires_on=31-01-2032&replaces=${SCAN}`,
      expect.any(File),
      derivedKey(KEY, 'file'),
    );
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('proposes a change of documents alone first, where there is none', async () => {
    await expect(addChangeFile(null, sent({ documentType: 'SIGNED_FORM' }))).rejects.toThrow(
      `/changes/${CHANGE}`,
    );
    expect(apiPost).toHaveBeenCalledWith(CHANGES, { row_version: 4, documents: true }, KEY);
    // The change's own version, not the member's.
    expect(apiPostFile.mock.calls[0]?.[0]).toBe(
      `${CHANGES}/${CHANGE}/documents/SIGNED_FORM?row_version=0`,
    );
  });

  it('says what a refused file leaves behind', async () => {
    apiPostFile.mockRejectedValue(refusal(422, 'document_store.content_mismatch'));
    expect(await addChangeFile(null, sent({}))).toMatchObject({
      formError: expect.stringMatching(
        /^This file isn't .*The change was proposed without it/,
      ) as string,
      fieldErrors: { file: 'Choose a JPEG, PNG or PDF file.' },
    });
    expect(await addChangeFile(null, sent({}, { changeId: CHANGE }))).toMatchObject({
      formError: "This file isn't what its name says it is. Nothing was saved.",
    });
    apiPost.mockRejectedValue(refusal(409, 'member.change_pending'));
    expect(await addChangeFile(null, sent({}))).toMatchObject({
      formError: expect.stringMatching(/^Another change to this member is waiting/) as string,
    });
  });

  it.each([
    ['member.document_limit_reached', { replaces: /Choose/ }],
    ['member.document_replacement_invalid', { replaces: /Choose/ }],
    ['member.change_not_pending', {}],
    ['member.change_stale', {}],
  ])('explains %s', async (code, fields) => {
    apiPostFile.mockRejectedValue(refusal(409, code));
    const result = await addChangeFile(null, sent({}, { changeId: CHANGE }));
    expect(result).toMatchObject({ ok: false, code });
    for (const [name, message] of Object.entries(fields)) {
      expect(result.ok ? '' : result.fieldErrors[name]).toMatch(message);
    }
  });
});

describe('removeChangeFile', () => {
  it('takes the file off, on the version the page showed', async () => {
    const form = sent({}, { changeId: CHANGE, documentId: SCAN });
    expect(await removeChangeFile(null, form)).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `${CHANGES}/${CHANGE}/documents/${SCAN}/remove`,
      { row_version: 4 },
      KEY,
    );
  });
});
