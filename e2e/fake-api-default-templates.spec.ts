import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/platform/notification-templates';
const ADMITTED = 'member.admitted/SMS/en';

async function client(
  request: APIRequestContext,
  scenario: ScenarioName,
  organisation: string = IDS.platformOrganisation,
) {
  const headers = await contextFor(request, scenario, null, organisation);
  return {
    get: (query = '') => request.get(api(`${PATH}${query}`), { headers }),
    put: (key: string, data: unknown) =>
      request.put(api(`${PATH}/${key}`), {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data,
      }),
  };
}

const refusal = async (response: { status: () => number; json: () => Promise<unknown> }) =>
  `${response.status()} ${((await response.json()) as { code: string }).code}`;

test.describe('fake API default message templates (platform #808, V91)', () => {
  test('lists the platform’s 46, and rewrites one at the version it was read', async ({
    request,
  }) => {
    const { get, put } = await client(request, 'default-templates');
    expect(await (await get()).json()).toMatchObject({ page: { total_items: 46 } });
    const body = 'Welcome, {member_name}.';
    expect(await (await put(ADMITTED, { body, row_version: 0 })).json()).toMatchObject({
      scope: 'PLATFORM',
      body,
      row_version: 1,
      active: true,
    });
    // The same text again changes nothing.
    expect(await (await put(ADMITTED, { body, row_version: 1 })).json()).toMatchObject({
      row_version: 1,
    });
    expect(
      await (await get('?event_code=member.admitted&channel=SMS&language=en')).json(),
    ).toMatchObject({ items: [{ body, row_version: 1 }] });
  });

  test('refuses in the platform’s order', async ({ request }) => {
    const { put } = await client(request, 'default-templates');
    const body = 'Welcome.';
    expect(await refusal(await put(ADMITTED, { body }))).toBe('400 validation_failed');
    expect(await refusal(await put('member.admitted/SMS/fr', { body, row_version: 0 }))).toBe(
      '404 resource_not_found',
    );
    expect(await refusal(await put(ADMITTED, { body: '{code}', row_version: 4 }))).toBe(
      '409 notification.template_stale',
    );
    expect(await refusal(await put(ADMITTED, { body: '{code}', row_version: 0 }))).toBe(
      '422 notification.template_placeholder_invalid',
    );
    expect(await refusal(await put(ADMITTED, { subject: 'No', body, row_version: 0 }))).toBe(
      '422 notification.template_subject_invalid',
    );
  });

  test('is the platform’s alone, and needs its own code to change', async ({ request }) => {
    const reader = await client(request, 'default-templates-read-only');
    expect((await reader.get()).status()).toBe(200);
    expect((await reader.put(ADMITTED, { body: 'Hi.', row_version: 0 })).status()).toBe(403);
    const tenant = await client(request, 'message-templates', IDS.greenfield);
    expect(await refusal(await tenant.get())).toBe('403 platform_context_required');
  });
});
