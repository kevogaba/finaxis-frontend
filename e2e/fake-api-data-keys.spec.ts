import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, TENANT_SCENARIO_IDS } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const api = (path: string) => `${FAKE_API_URL}/api/v1${path}`;

/** A fresh run of `scenario`, with a context token for `organisationId`. */
async function signIn(request: APIRequestContext, scenario: string, organisationId: string) {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(api('/auth/select-organisation'), {
    headers: authorization,
    data: { organisation_id: organisationId },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

const PWANI = TENANT_SCENARIO_IDS.pwani;
const UMOJA = TENANT_SCENARIO_IDS.umoja;
const ROTATED_AT = '2026-12-22T09:00:00.000Z';

test.describe('fake API tenant data keys (platform #505, ADR 0060 W6)', () => {
  test('lists an institution’s versions newest first, paged, with no key material', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys', IDS.platformOrganisation);

    const listed = await request.get(api(`/platform/tenants/${PWANI}/data-keys?page=0&size=10`), {
      headers,
    });
    expect(listed.status()).toBe(200);
    const body = (await listed.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      items: [
        {
          version: 1,
          status: 'ACTIVE',
          algorithm: 'AES-256-GCM',
          kek_reference: 'config:local1',
          activated_at: '2026-07-01T08:00:00.000Z',
          retired_at: null,
          destroyed_at: null,
          ciphertext_count: 1204,
        },
      ],
      page: { number: 0, size: 10, total_items: 1, total_pages: 1, has_next: false },
    });
    expect(JSON.stringify(body)).not.toMatch(/wrapped|plaintext/);
  });

  test('refuses a bad page, an unknown tenant, the platform organisation and a missing view', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys', IDS.platformOrganisation);
    const bad = await request.get(api(`/platform/tenants/${PWANI}/data-keys?size=0`), { headers });
    expect(bad.status()).toBe(400);
    expect(await bad.json()).toMatchObject({ code: 'invalid_parameter' });

    const unknown = await request.get(
      api(`/platform/tenants/${randomUUID()}/data-keys?page=0&size=10`),
      { headers },
    );
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: 'resource_not_found' });

    const platform = await request.get(
      api(`/platform/tenants/${IDS.platformOrganisation}/data-keys`),
      { headers },
    );
    expect(platform.status()).toBe(409);
    expect(await platform.json()).toMatchObject({
      code: 'lifecycle.platform_organisation_protected',
    });

    const denied = await signIn(request, 'data-keys-denied', IDS.platformOrganisation);
    const refused = await request.get(api(`/platform/tenants/${PWANI}/data-keys`), {
      headers: denied,
    });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
  });

  test('rotates the key: the new version is active, the old one decrypts only, and a retry replays', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys', IDS.platformOrganisation);
    const key = randomUUID();
    const rotated = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers: { ...headers, 'Idempotency-Key': key },
      data: { reason: 'Scheduled quarterly rotation' },
    });
    expect(rotated.status()).toBe(200);
    expect(await rotated.json()).toEqual({ version: 2, previous_version: 1 });

    const replayed = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers: { ...headers, 'Idempotency-Key': key },
      data: { reason: 'Scheduled quarterly rotation' },
    });
    expect(replayed.status()).toBe(200);
    expect(replayed.headers()['idempotency-replayed']).toBe('true');
    expect(await replayed.json()).toEqual({ version: 2, previous_version: 1 });

    const listed = await request.get(api(`/platform/tenants/${PWANI}/data-keys?page=0&size=10`), {
      headers,
    });
    expect(await listed.json()).toMatchObject({
      items: [
        {
          version: 2,
          status: 'ACTIVE',
          activated_at: ROTATED_AT,
          retired_at: null,
          ciphertext_count: 0,
        },
        {
          version: 1,
          status: 'DECRYPT_ONLY',
          retired_at: ROTATED_AT,
          ciphertext_count: 1204,
        },
      ],
      page: { total_items: 2 },
    });
  });

  test('checks the body before the gate, then the permission named, then the tenant', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys', IDS.platformOrganisation);
    const blank = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers,
      data: { reason: '   ' },
    });
    expect(blank.status()).toBe(400);
    expect(await blank.json()).toMatchObject({ code: 'validation_failed' });

    const tooLong = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers,
      data: { reason: 'x'.repeat(501) },
    });
    expect(tooLong.status()).toBe(400);

    // A caller with the view but not the rotate code is refused by the route's authority.
    const readOnly = await signIn(request, 'data-keys-read-only', IDS.platformOrganisation);
    const forbidden = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers: readOnly,
      data: { reason: 'Rotate' },
    });
    expect(forbidden.status()).toBe(403);
    // The route's own authority (`@PreAuthorize`) refuses first, without naming a code.
    expect(await forbidden.json()).toMatchObject({
      code: 'forbidden',
      detail: 'You are not permitted to perform this action.',
    });
  });

  test('refuses a tenant that holds no live data, and an unknown tenant, after the permission', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys', IDS.platformOrganisation);
    const draft = await request.post(api(`/platform/tenants/${UMOJA}/data-keys/rotate`), {
      headers,
      data: { reason: 'Rotate' },
    });
    expect(draft.status()).toBe(409);
    expect(await draft.json()).toMatchObject({ code: 'data_keys.tenant_not_eligible' });

    const unknown = await request.post(api(`/platform/tenants/${randomUUID()}/data-keys/rotate`), {
      headers,
      data: { reason: 'Rotate' },
    });
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: 'resource_not_found' });
  });

  test('refuses a rotate with no active key, and a view-only holder names the missing view', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys-no-active', IDS.platformOrganisation);
    const listed = await request.get(api(`/platform/tenants/${PWANI}/data-keys?page=0&size=10`), {
      headers,
    });
    expect(await listed.json()).toMatchObject({ items: [], page: { total_items: 0 } });

    const noKey = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers,
      data: { reason: 'Rotate' },
    });
    expect(noKey.status()).toBe(409);
    expect(await noKey.json()).toMatchObject({ code: 'data_keys.no_active_key' });

    // The rotate code without its view passes the route's authority, then the service names the view.
    const rotateOnly = await signIn(request, 'data-keys-rotate-only', IDS.platformOrganisation);
    const named = await request.post(api(`/platform/tenants/${PWANI}/data-keys/rotate`), {
      headers: rotateOnly,
      data: { reason: 'Rotate' },
    });
    expect(named.status()).toBe(403);
    expect(await named.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: tenant_data_key.view.',
    });
  });

  test('destroys a retired version once, and refuses an active, used, destroyed or unknown one', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys-retired', IDS.platformOrganisation);
    const destroy = (version: number, key: string = randomUUID()) =>
      request.post(api(`/platform/tenants/${PWANI}/data-keys/${version}/destroy`), {
        headers: { ...headers, 'Idempotency-Key': key },
        data: { reason: 'Re-encryption done' },
      });

    for (const [version, status, code] of [
      [3, 409, 'data_keys.version_not_retired'],
      [2, 409, 'data_keys.ciphertext_remains'],
      [9, 404, 'data_keys.version_not_found'],
    ] as const) {
      const refused = await destroy(version);
      expect(refused.status()).toBe(status);
      expect(await refused.json()).toMatchObject({ code });
    }

    const key = randomUUID();
    expect((await destroy(1, key)).status()).toBe(204);
    const replayed = await destroy(1, key);
    expect(replayed.status()).toBe(204);
    expect(replayed.headers()['idempotency-replayed']).toBe('true');
    const again = await destroy(1);
    expect(await again.json()).toMatchObject({ code: 'data_keys.version_not_retired' });

    const listed = await request.get(api(`/platform/tenants/${PWANI}/data-keys`), { headers });
    expect(await listed.json()).toMatchObject({
      items: [{ version: 3 }, { version: 2 }, { version: 1, status: 'DESTROYED' }],
    });
  });

  test('re-wraps a batch at a time until none remain, and refuses a reader', async ({
    request,
  }) => {
    const headers = await signIn(request, 'data-keys-retired', IDS.platformOrganisation);
    const rewrap = (as: Record<string, string>) =>
      request.post(api('/platform/data-keys/kek-rewrap'), {
        headers: as,
        data: { reason: 'New key-encryption key' },
      });
    expect(await (await rewrap(headers)).json()).toEqual({ rewrapped: 2, remaining: 1 });
    expect(await (await rewrap(headers)).json()).toEqual({ rewrapped: 1, remaining: 0 });
    expect(await (await rewrap(headers)).json()).toEqual({ rewrapped: 0, remaining: 0 });

    const reader = await signIn(request, 'data-keys-read-only', IDS.platformOrganisation);
    expect((await rewrap(reader)).status()).toBe(403);
  });
});
