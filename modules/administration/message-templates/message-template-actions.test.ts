import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPut, readMessageWordings, redirect, refresh } = vi.hoisted(() => ({
  apiPut: vi.fn(),
  readMessageWordings: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${to}`), { digest: 'NEXT_REDIRECT' });
  }),
  refresh: vi.fn(),
}));
vi.mock('next/cache', () => ({ refresh }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPut }));
vi.mock('./message-template-service', () => ({ readMessageWordings }));

const { saveDefaultTemplate, saveMessageTemplate } = await import('./message-template-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const STALE = 'notification.template_stale';
const PATH = '/api/v1/tenant/notification-templates/member.admitted/EMAIL/en';
const form = (over: Record<string, string> = {}) => {
  const data = new FormData();
  const fields = {
    idempotencyKey: KEY,
    eventCode: 'member.admitted',
    channel: 'EMAIL',
    language: 'en',
    ownVersion: '',
    subject: 'Welcome',
    // A form's line breaks arrive as CRLF.
    body: 'Dear {member_name},\r\n\r\nWelcome.',
    active: 'true',
    ...over,
  };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const BODY = {
  subject: 'Welcome',
  body: 'Dear {member_name},\n\nWelcome.',
  active: true,
};
const save = (over?: Record<string, string>) => saveMessageTemplate(null, form(over));

beforeEach(() => {
  vi.clearAllMocks();
  apiPut.mockResolvedValue({});
  readMessageWordings.mockResolvedValue({ own: null, platform: null });
});

describe('saveDefaultTemplate', () => {
  const DEFAULT = '/api/v1/platform/notification-templates/member.admitted/EMAIL/en';
  const saveDefault = (over?: Record<string, string>) =>
    saveDefaultTemplate(null, form({ ownVersion: '2', ...over }));

  it('rewrites the default at the version it was read, with nothing to switch off', async () => {
    await expect(saveDefault()).rejects.toThrow(
      'NEXT_REDIRECT:/platform-admin/message-templates/member-admitted/EMAIL/en',
    );
    expect(apiPut).toHaveBeenCalledWith(
      DEFAULT,
      { subject: BODY.subject, body: BODY.body, row_version: 2 },
      KEY,
    );
    expect(readMessageWordings).not.toHaveBeenCalled();
  });

  it('is refused without a version, and explains one that has moved', async () => {
    expect(await saveDefault({ ownVersion: '' })).toMatchObject({ ok: false });
    expect(apiPut).not.toHaveBeenCalled();
    apiPut.mockRejectedValue(new BackendApiError(409, { code: STALE }));
    expect(await saveDefault()).toMatchObject({
      code: STALE,
      formError: expect.stringMatching(/changed after you opened this page/) as string,
    });
  });
});

describe('saveMessageTemplate', () => {
  it('saves a first wording, then opens the message', async () => {
    await expect(save()).rejects.toThrow(
      'NEXT_REDIRECT:/admin/message-templates/member-admitted/EMAIL/en',
    );
    expect(apiPut).toHaveBeenCalledWith(PATH, BODY, KEY);
    expect(refresh).toHaveBeenCalled();
  });

  it('sends an SMS without a subject', async () => {
    await expect(save({ channel: 'SMS', subject: 'left over' })).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPut).toHaveBeenCalledWith(
      PATH.replace('EMAIL', 'SMS'),
      { body: BODY.body, active: true },
      KEY,
    );
  });

  it('sends the version of the wording it replaces, and leaves the check to the platform', async () => {
    await expect(save({ ownVersion: '4' })).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPut).toHaveBeenCalledWith(PATH, { ...BODY, row_version: 4 }, KEY);
    expect(readMessageWordings).not.toHaveBeenCalled();
  });

  it('explains a wording saved since the page was opened', async () => {
    apiPut.mockRejectedValue(new BackendApiError(409, { code: STALE }));
    expect(await save({ ownVersion: '3' })).toMatchObject({
      ok: false,
      code: STALE,
      formError: expect.stringMatching(/changed after you opened this page/) as string,
    });
  });

  // A first wording has no version to send, and the platform overwrites without one.
  it('refuses a first wording when somebody else has saved one', async () => {
    readMessageWordings.mockResolvedValue({
      own: { ...BODY, body: 'Somebody else’s.', rowVersion: 0 },
      platform: null,
    });
    expect(await save()).toMatchObject({ ok: false, code: STALE });
    expect(apiPut).not.toHaveBeenCalled();
  });

  it('lets a retry of a first wording through when what is stored is what it saves', async () => {
    readMessageWordings.mockResolvedValue({ own: { ...BODY, rowVersion: 0 }, platform: null });
    await expect(save()).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPut).toHaveBeenCalledOnce();
  });

  it('checks the lengths itself, and sends nothing to an address that is no message', async () => {
    expect(await save({ body: ' ' })).toMatchObject({
      ok: false,
      fieldErrors: { body: 'Enter the message.' },
    });
    expect(await save({ eventCode: '../settings' })).toMatchObject({ ok: false });
    expect(apiPut).not.toHaveBeenCalled();
  });

  it.each([
    [422, 'notification.template_language_unsupported', /doesn't use this language/],
    [409, 'notification.business_date_missing', /no business date yet/],
    [404, 'resource_not_found', /isn’t sent/],
  ])('explains %s %s', async (status, code, text) => {
    apiPut.mockRejectedValue(new BackendApiError(status, { code }));
    expect(await save()).toMatchObject({
      ok: false,
      formError: expect.stringMatching(text) as string,
    });
  });

  it.each([
    ['notification.template_subject_invalid', 'subject'],
    ['notification.template_body_invalid', 'body'],
    ['notification.template_placeholder_invalid', 'body'],
  ])('takes %s to its field', async (code, field) => {
    apiPut.mockRejectedValue(new BackendApiError(422, { code }));
    const result = await save();
    expect(result.ok ? {} : result.fieldErrors).toHaveProperty(field);
  });
});
