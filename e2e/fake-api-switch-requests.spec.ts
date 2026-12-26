import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { SWITCH_REQUEST_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const REQUESTS = api('/tenant/maker-checker-switch-requests');
const SETTINGS = api('/tenant/settings');
const STATUS = 'require_maker_checker_for_member_status';
const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];

async function client(request: APIRequestContext, scenario: ScenarioName = 'switch-requests') {
  const headers = await contextFor(request, scenario, null);
  const post = (path: string, data: unknown = {}) =>
    request.post(`${REQUESTS}${path}`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
  const put = (key: string, value: string) =>
    request.put(`${SETTINGS}/${key}`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { value },
    });
  const get = (url: string) => request.get(url, { headers });
  return { post, put, get };
}

test.describe('fake API requests to turn a second-person check off (platform ADR 0066)', () => {
  test('lists the newest first, one status at a time', async ({ request }) => {
    const { get } = await client(request);
    const idsOf = async (query: string) =>
      ((await (await get(`${REQUESTS}${query}`)).json()) as { items: { id: string }[] }).items.map(
        ({ id }) => id,
      );
    expect(await idsOf('')).toEqual([
      SWITCH_REQUEST_IDS.toDecide,
      SWITCH_REQUEST_IDS.own,
      SWITCH_REQUEST_IDS.stale,
      SWITCH_REQUEST_IDS.rejected,
    ]);
    expect(await idsOf('?status=REJECTED')).toEqual([SWITCH_REQUEST_IDS.rejected]);
    expect((await get(`${REQUESTS}?status=OFF`)).status()).toBe(400);
    expect((await get(`${REQUESTS}/${randomUUID()}`)).status()).toBe(404);
  });

  test('turns the check off only once somebody else approves', async ({ request }) => {
    const { get, post, put } = await client(request);
    const value = async () =>
      ((await (await get(`${SETTINGS}/${STATUS}`)).json()) as { value: string }).value;
    expect(await codeOf(await put(STATUS, 'false'))).toEqual([
      409,
      'lifecycle.maker_checker_switch_needs_approval',
    ]);
    expect(await value()).toBe('true');
    expect((await post(`/${SWITCH_REQUEST_IDS.toDecide}/approve`)).status()).toBe(200);
    expect(await value()).toBe('false');
    expect(await codeOf(await post('', { setting: STATUS, reason: 'Again.' }))).toEqual([
      409,
      'lifecycle.maker_checker_switch_already_off',
    ]);
    // Back on is an ordinary write.
    expect((await put(STATUS, 'true')).status()).toBe(200);
    expect((await post('', { setting: STATUS, reason: 'Again.' })).status()).toBe(201);
  });

  test('refuses what the platform does', async ({ request }) => {
    const { post } = await client(request);
    const refusals: [string, unknown, number, string][] = [
      ['', { setting: STATUS, reason: 'Me too.' }, 409, 'request_pending'],
      [`/${SWITCH_REQUEST_IDS.own}/approve`, {}, 403, 'self_decision'],
      [`/${SWITCH_REQUEST_IDS.own}/reject`, { reason: 'No.' }, 403, 'self_decision'],
      [`/${SWITCH_REQUEST_IDS.toDecide}/withdraw`, {}, 403, 'not_requester'],
      [`/${SWITCH_REQUEST_IDS.stale}/approve`, {}, 409, 'request_stale'],
      [`/${SWITCH_REQUEST_IDS.rejected}/approve`, {}, 409, 'request_not_pending'],
    ];
    for (const [path, body, status, code] of refusals) {
      expect(await codeOf(await post(path, body)), path).toEqual([
        status,
        `lifecycle.maker_checker_switch_${code}`,
      ]);
    }
    expect(
      await codeOf(await post('', { setting: 'member_number_prefix', reason: 'Off.' })),
    ).toEqual([422, 'lifecycle.not_a_maker_checker_switch']);
  });

  test('takes the three older checks too, each only while it is on', async ({ request }) => {
    const { post, put } = await client(request);
    const ask = (key: string) =>
      post('', { setting: `require_maker_checker_for_${key}`, reason: 'Off.' });
    expect((await ask('user_invites')).status()).toBe(201);
    expect((await ask('branch_creation')).status()).toBe(201);
    // Closing a period starts off.
    expect(await codeOf(await ask('period_close'))).toEqual([
      409,
      'lifecycle.maker_checker_switch_already_off',
    ]);
    expect((await put('require_maker_checker_for_period_close', 'true')).status()).toBe(200);
    expect((await ask('period_close')).status()).toBe(201);
  });

  test('needs its own permission', async ({ request }) => {
    const { get, post } = await client(request, 'switch-requests-reader');
    expect((await get(REQUESTS)).status()).toBe(200);
    expect((await post(`/${SWITCH_REQUEST_IDS.toDecide}/approve`)).status()).toBe(403);
  });
});
