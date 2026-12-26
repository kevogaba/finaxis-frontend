import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<(path: string, body: unknown, key: string) => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const { approveChange, rejectChange, withdrawChange } = await import('./change-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const CHANGE = '1ea00000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const PATH = `/api/v1/members/${MEMBER}/changes/${CHANGE}`;
const sent = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    changeId: CHANGE,
    rowVersion: '2',
    ...fields,
  })) {
    formData.set(name, value);
  }
  return formData;
};
const refused = (status: number, code: string, field?: string) => {
  apiPost.mockRejectedValue(
    new BackendApiError(status, { code, requestId: 'req-1', ...(field && { field }) }),
  );
};

beforeEach(() => vi.resetAllMocks());

describe('withdrawChange and rejectChange', () => {
  it('send the version the page showed, and why it was rejected', async () => {
    apiPost.mockResolvedValue({});
    await expect(withdrawChange(null, sent())).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/withdraw`, { row_version: 2 }, KEY);
    await expect(rejectChange(null, sent({ reason: ' Wrong name. ' }))).resolves.toEqual({
      ok: true,
    });
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/reject`,
      { row_version: 2, reason: 'Wrong name.' },
      KEY,
    );
    await expect(rejectChange(null, sent({ reason: ' ' }))).resolves.toMatchObject({ ok: false });
  });

  it.each([
    ['member.change_not_pending', /already decided or withdrawn/],
    ['member.change_not_proposer', /Only the person who proposed/],
    ['member.change_checker_is_proposer', /somebody else has to decide/],
  ])('explains %s', async (code, message) => {
    refused(409, code);
    const result = await withdrawChange(null, sent());
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});

describe('approveChange', () => {
  it('sends the numbers typed again, and nothing for a change that writes none', async () => {
    apiPost.mockResolvedValue({});
    await approveChange(
      null,
      sent({ types: 'TAX_ID,PHONE', TAX_ID: ' A1 ', PHONE: '+254700000199' }),
    );
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/approve`,
      {
        row_version: 2,
        confirmations: [
          { identifier_type: 'TAX_ID', value: 'A1' },
          { identifier_type: 'PHONE', value: '+254700000199' },
        ],
      },
      KEY,
    );
    await approveChange(null, sent({ types: '' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/approve`,
      { row_version: 2, confirmations: [] },
      KEY,
    );
  });

  it('asks for each number before anything is sent', async () => {
    await expect(
      approveChange(null, sent({ types: 'PASSPORT,PHONE', PASSPORT: '', PHONE: '12' })),
    ).resolves.toMatchObject({
      ok: false,
      fieldErrors: {
        PASSPORT: 'Type the number.',
        PHONE: expect.stringMatching(/phone number/i) as string,
      },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says who else has to approve a new number of a member you imported', async () => {
    refused(403, 'member.verifier_is_maker');
    await expect(approveChange(null, sent({ types: '' }))).resolves.toMatchObject({
      ok: false,
      formError: expect.stringMatching(/import.*somebody else/) as string,
    });
  });

  it('takes a number that doesn’t match back to its field when only one was typed', async () => {
    refused(422, 'member.confirmation_mismatch');
    await expect(
      approveChange(null, sent({ types: 'TAX_ID', TAX_ID: 'A1' })),
    ).resolves.toMatchObject({
      formError: 'Nothing was approved. Read the number again and type it.',
      fieldErrors: { TAX_ID: 'This is not the number in the change.' },
    });
    await expect(
      approveChange(null, sent({ types: 'TAX_ID,PASSPORT', TAX_ID: 'A1', PASSPORT: 'B12345' })),
    ).resolves.toMatchObject({
      formError:
        'Nothing was approved. One of these is not the number in the change. Read each again and type it.',
      fieldErrors: {},
    });
  });

  it.each([
    ['member.document_required', 'SIGNED_FORM', /Nothing was approved\. Needs a signed form/],
    ['member.document_expired', 'ID_SCAN', /identity document has expired/],
    ['member.allocation_incomplete', undefined, /shares have to come to 100\.00%/],
    ['member.change_stale', undefined, /changed after this was proposed/],
    ['member.change_not_allowed', undefined, /can no longer be changed/],
    ['member.identifier_duplicate', undefined, /Another member already has/],
    ['regulatory.parameter_missing', undefined, /regulatory pack doesn't say/],
  ])('explains %s', async (code, field, message) => {
    refused(422, code, field);
    const result = await approveChange(null, sent({ types: '' }));
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
