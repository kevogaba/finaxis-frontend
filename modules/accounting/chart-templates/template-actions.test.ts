import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost, redirect } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));

const actions = await import('./template-actions');
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0c000000-0000-4000-8000-000000000001';
const PATH = '/api/v1/accounting/chart-template-adoptions';
const WIRE = {
  id: ID,
  chart_template_id: ID,
  language_code: 'en',
  status: 'PENDING_APPROVAL',
  account_count: null,
  status_reason: null,
  created_by: ID,
  created_at: '2026-12-01T08:00:00Z',
  decided_by: null,
  decided_at: null,
};
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const refuse = (status: number, code: string) =>
  new BackendApiError(status, { code: `accounting.${code}` });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requestTemplateAction', () => {
  it('requests the template in the language shown, then opens the request', async () => {
    apiPost.mockResolvedValue(WIRE);
    await expect(actions.requestTemplateAction(ID, 'en', null, form())).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/accounts/templates/requests/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(PATH, { chart_template_id: ID, language_code: 'en' }, KEY);
  });

  it.each([
    [409, 'chart_not_empty', /already has accounts/],
    [409, 'chart_template_adoption_exists', /already been requested/],
    [409, 'chart_template_not_active', /no longer offered/],
    [422, 'chart_template_not_in_pack', /no longer offered/],
    [422, 'chart_template_language_unavailable', /language/],
    [409, 'classification_pack_missing', /no regulatory pack in force/],
  ])('%i %s is explained', async (status, code, message) => {
    apiPost.mockRejectedValue(refuse(status, code));
    expect(await actions.requestTemplateAction(ID, 'en', null, form())).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
  });
});

describe('decideAdoptionAction', () => {
  it('approves and withdraws with no body, and rejects with the reason', async () => {
    apiPost.mockResolvedValue(WIRE);
    await actions.decideAdoptionAction(ID, 'approve', null, form());
    await actions.decideAdoptionAction(ID, 'withdraw', null, form());
    await actions.decideAdoptionAction(ID, 'reject', null, form({ reason: ' Wrong language ' }));
    expect(apiPost.mock.calls).toEqual([
      [`${PATH}/${ID}/approve`, {}, KEY],
      [`${PATH}/${ID}/withdraw`, {}, KEY],
      [`${PATH}/${ID}/reject`, { reason: 'Wrong language' }, KEY],
    ]);
  });

  it('refuses an unknown verb and a blank reason before any call', async () => {
    expect((await actions.decideAdoptionAction(ID, 'constructor', null, form())).ok).toBe(false);
    expect(
      await actions.decideAdoptionAction(ID, 'reject', null, form({ reason: ' ' })),
    ).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(String) as string } });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'chart_template_adoption_self_approval', /someone else must decide/],
    [409, 'chart_template_adoption_not_pending', /no longer waiting/],
    [409, 'chart_not_empty', /already has accounts/],
    [409, 'chart_template_line_missing', /platform operator/],
    [422, 'gl_account_unclassified', /platform operator/],
  ])('%i %s is explained on an approval', async (status, code, message) => {
    apiPost.mockRejectedValue(refuse(status, code));
    expect(await actions.decideAdoptionAction(ID, 'approve', null, form())).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
  });

  it('says that only the requester withdraws', async () => {
    apiPost.mockRejectedValue(refuse(403, 'chart_template_adoption_not_the_maker'));
    expect(await actions.decideAdoptionAction(ID, 'withdraw', null, form())).toMatchObject({
      formError: expect.stringMatching(/Only the person who requested/) as string,
    });
  });
});
