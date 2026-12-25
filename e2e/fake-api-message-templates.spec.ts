import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/notification-templates';

interface Row {
  event_code: string;
  channel: string;
  language: string;
  scope: string;
  active: boolean;
  row_version: number;
  placeholders: string[];
  required_placeholders: string[];
}

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return {
    get: (query = '') => request.get(api(`${PATH}${query}`), { headers }),
    put: (key: string, data: unknown) =>
      request.put(api(`${PATH}/${key}`), {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data,
      }),
  };
}

const rowsIn = async (response: { json: () => Promise<unknown> }) =>
  (await response.json()) as { items: Row[]; page: { total_items: number } };
const refusal = async (response: { status: () => number; json: () => Promise<unknown> }) =>
  `${response.status()} ${((await response.json()) as { code: string }).code}`;

test.describe('fake API message templates (platform #536, V80)', () => {
  test('lists the institution’s texts, then the platform’s 46', async ({ request }) => {
    const { get } = await client(request, 'message-templates');
    const { items, page } = await rowsIn(await get('?size=100'));
    expect(page.total_items).toBe(49);
    expect(items.map(({ scope }) => scope).indexOf('PLATFORM')).toBe(3);
    expect(items[3]).toMatchObject({
      event_code: 'member.acknowledgement.requested',
      channel: 'SMS',
      language: 'en',
      subject: null,
      body: '{society_name}: Dear {member_name}. Your confirmation code is {code}. Give it to our officer only if you agree to the request.',
      placeholders: ['member_name', 'society_name', 'code'],
      required_placeholders: ['code'],
    });
    const one = await rowsIn(await get('?event_code=member.admitted&channel=SMS&language=en'));
    expect(one.items.map(({ scope }) => scope)).toEqual(['TENANT', 'PLATFORM']);
    expect(await refusal(await get('?channel=FAX'))).toBe('400 invalid_parameter');
  });

  test('checks the version it is sent, and only then', async ({ request }) => {
    const { put } = await client(request, 'message-templates');
    const text = { body: 'Hello, {member_name}.', active: true };
    const stale = '409 notification.template_stale';
    expect(await refusal(await put('member.admitted/SMS/en', { ...text, row_version: 0 }))).toBe(
      stale,
    );
    // The institution has no wording of its own here.
    expect(await refusal(await put('member.dormant/SMS/en', { ...text, row_version: 0 }))).toBe(
      stale,
    );
    const saved = await put('member.admitted/SMS/en', { ...text, row_version: 1 });
    expect(await saved.json()).toMatchObject({ row_version: 2 });
    expect(await refusal(await put('member.admitted/SMS/en', { ...text, row_version: -1 }))).toBe(
      '400 validation_failed',
    );
  });

  test('saves a text whole, whatever it replaces, when no version is sent', async ({ request }) => {
    const { get, put } = await client(request, 'message-templates');
    const text = { body: 'Welcome, {member_name}.', active: true };
    const saved = await put('member.admitted/SMS/en', text);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({ ...text, scope: 'TENANT', row_version: 2 });
    // The same again changes nothing.
    expect(await (await put('member.admitted/SMS/en', text)).json()).toMatchObject({
      row_version: 2,
    });
    const first = await put('member.exited/EMAIL/en', { ...text, subject: 'Goodbye' });
    expect(await first.json()).toMatchObject({ subject: 'Goodbye', row_version: 0 });
    expect((await rowsIn(await get())).page.total_items).toBe(50);
  });

  test('refuses what the platform does', async ({ request }) => {
    const { put } = await client(request, 'message-templates');
    const text = { body: 'Welcome.', active: true };
    const of = async (key: string, over: Record<string, unknown> = {}) =>
      refusal(await put(key, { ...text, ...over }));
    expect(await of('member.new/SMS/en')).toBe('404 resource_not_found');
    expect(await of('member.acknowledgement.requested/EMAIL/en')).toBe('404 resource_not_found');
    expect(await of('member.admitted/SMS/fr')).toBe(
      '422 notification.template_language_unsupported',
    );
    expect(await of('member.admitted/EMAIL/en')).toBe('422 notification.template_subject_invalid');
    expect(await of('member.admitted/SMS/en', { subject: 'Hello' })).toBe(
      '422 notification.template_subject_invalid',
    );
    expect(await of('member.admitted/SMS/en', { body: 'a'.repeat(481) })).toBe(
      '422 notification.template_body_invalid',
    );
    expect(await of('member.admitted/SMS/en', { body: 'By {due_date}' })).toBe(
      '422 notification.template_placeholder_invalid',
    );
    expect(await of('member.acknowledgement.requested/SMS/en')).toBe(
      '422 notification.template_placeholder_invalid',
    );
    expect(await of('member.admitted/SMS/en', { body: ' ' })).toBe('400 validation_failed');
  });

  test('switches off a text whose language the pack has dropped, and not on', async ({
    request,
  }) => {
    const { put } = await client(request, 'message-templates');
    const text = { body: 'Kwaheri {member_name}.' };
    expect(await refusal(await put('member.exited/SMS/sw', { ...text, active: true }))).toBe(
      '422 notification.template_language_unsupported',
    );
    const off = await put('member.exited/SMS/sw', { ...text, active: false });
    expect(await off.json()).toMatchObject({ active: false, row_version: 2 });
  });

  test('is closed to a reader without the codes', async ({ request }) => {
    const { get, put } = await client(request, 'message-templates-denied');
    expect((await get()).status()).toBe(403);
    expect((await put('member.admitted/SMS/en', { body: 'Hi', active: true })).status()).toBe(403);
  });
});
