import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { FAILED_JOB_IDS, IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/platform/failed-jobs';
const WELCOME = `${PATH}/${FAILED_JOB_IDS.welcome}/rerun`;
type Request = Parameters<typeof contextFor>[0];

const platform = (request: Request, scenario: Parameters<typeof contextFor>[1] = 'failed-jobs') =>
  contextFor(request, scenario, null, IDS.platformOrganisation);
const send = (
  request: Request,
  headers: Record<string, string>,
  path: string,
  data: unknown,
  key: string = randomUUID(),
) => request.post(api(path), { headers: { ...headers, 'Idempotency-Key': key }, data });
const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;

test.describe('fake API failed jobs (platform ADR 0063 decision 13)', () => {
  test('lists them a page at a time, the latest failure first', async ({ request }) => {
    const headers = await platform(request);
    const response = await request.get(api(`${PATH}?size=10`), { headers });
    expect(response.status()).toBe(200);
    const page = (await response.json()) as { items: unknown[]; page: { total_items: number } };
    expect(page.page.total_items).toBe(13);
    expect(page.items).toHaveLength(10);
    expect(page.items[0]).toEqual({
      id: FAILED_JOB_IDS.provisioning,
      kind: 'KeycloakUserProvisioning',
      failure: 'IDENTITY_PROVIDER_FAILED:UNAVAILABLE',
      failed_at: '2026-12-23T22:28:00.000Z',
      failures: 21,
    });
  });

  test('accepts one rerun with no body, replays it, and refuses a second', async ({ request }) => {
    const headers = await platform(request);
    const key = randomUUID();
    const body = { reason: 'Mail is back' };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const accepted = await send(request, headers, WELCOME, body, key);
      expect(accepted.status()).toBe(202);
      expect(await accepted.text()).toBe('');
    }
    const again = await send(request, headers, WELCOME, body);
    expect(again.status()).toBe(409);
    expect(await codeOf(again)).toBe('conflict');
    const unknown = await send(request, headers, `${PATH}/${randomUUID()}/rerun`, body);
    expect(unknown.status()).toBe(404);
  });

  test('runs a whole kind again and leaves the others', async ({ request }) => {
    const headers = await platform(request);
    const body = { kind: 'KeycloakUserProvisioning', reason: 'Keycloak is back' };
    const response = await send(request, headers, `${PATH}/rerun`, body);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ requeued: 11, more: false });
    const left = await request.get(api(PATH), { headers });
    expect(((await left.json()) as { page: { total_items: number } }).page.total_items).toBe(2);
  });

  test('checks the body, then the permission', async ({ request }) => {
    const headers = await platform(request);
    const blank = await send(request, headers, WELCOME, { reason: ' ' });
    expect(blank.status()).toBe(400);
    const badId = await send(request, headers, `${PATH}/nope/rerun`, { reason: 'x' });
    expect(await codeOf(badId)).toBe('invalid_parameter');
    const reader = await platform(request, 'failed-jobs-read-only');
    const refused = await send(request, reader, WELCOME, { reason: 'Mail is back' });
    expect(refused.status()).toBe(403);
    const outsider = await platform(request, 'platform-operator');
    expect((await request.get(api(PATH), { headers: outsider })).status()).toBe(403);
  });
});
