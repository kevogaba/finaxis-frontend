import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPostFile } = vi.hoisted(() => ({
  apiPostFile: vi.fn<(path: string, file: File, key: string) => Promise<unknown>>(),
}));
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
vi.mock('@/lib/api/tenant-api', () => ({ apiPostFile }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const { uploadImport } = await import('./import-actions');

const KEY = '0f000000-0000-4000-8000-000000000001';
const IMPORT = '1f100000-0000-4000-8000-000000000001';
const upload = (file?: File) => {
  const formData = new FormData();
  formData.set('idempotencyKey', KEY);
  if (file) formData.set('file', file);
  return uploadImport(null, formData);
};
const csv = (type: string) => new File(['MEMBER,1'], 'members.csv', { type });

beforeEach(() => {
  vi.resetAllMocks();
  apiPostFile.mockResolvedValue({ id: IMPORT, status: 'VALIDATING', row_version: 0 });
});

describe('uploadImport', () => {
  // Windows calls a CSV file an Excel one, and some systems call it nothing.
  it.each(['text/csv', 'application/vnd.ms-excel', ''])('sends CSV called "%s"', async (type) => {
    await expect(upload(csv(type))).rejects.toThrow(`NEXT_REDIRECT:/members/imports/${IMPORT}`);
    const [path, file, key] = apiPostFile.mock.calls[0] ?? [];
    expect([path, file?.type, key]).toEqual(['/api/v1/member-imports', 'text/csv', KEY]);
    expect(await file?.text()).toBe('MEMBER,1');
  });

  it.each([
    [undefined, 'Choose a file.'],
    [new File([], 'members.csv'), 'This file is empty. Choose another.'],
    [new File(['x'], 'members.xlsx'), 'Choose a CSV file.'],
    [
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'members.csv'),
      'This file is larger than 5 MB. Split it into several files.',
    ],
  ])('refuses what the platform would', async (file, message) => {
    expect(await upload(file)).toMatchObject({ fieldErrors: { file: message } });
    expect(apiPostFile).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'member.import_already_open', /Another import is still open/],
    [409, 'member.business_date_missing', /no business date/],
    [422, 'document_store.content_mismatch', /isn't text/],
    [503, 'document_store.unavailable', /can't be saved/],
  ])('explains %s %s', async (status, code, message) => {
    apiPostFile.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
    expect(await upload(csv('text/csv'))).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
  });
});
