import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { IDS, TENANT_SCENARIO_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const BINDINGS = (tenantId: string) => `/platform/tenants/${tenantId}/regulatory-bindings`;

/** A mutation with a fresh Idempotency-Key, as the form mints one per mount. */
const mutate = (
  request: Parameters<typeof contextFor>[0],
  headers: Record<string, string>,
  path: string,
  data: unknown,
) =>
  request.post(api(path), {
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    data,
  });

test.describe('fake API regulatory bindings (platform #513, ADR 0060 W3)', () => {
  test('lists an institution history newest first, with its binding in force', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const response = await request.get(api(`${BINDINGS(TENANT_SCENARIO_IDS.pwani)}?size=10`), {
      headers,
    });

    expect(response.status()).toBe(200);
    const body = (await response.json()) as {
      items: { status: string; regulatory_pack_code: string; effective_from: string }[];
      page: { total_items: number };
    };
    expect(body.page.total_items).toBe(1);
    expect(body.items[0]).toMatchObject({
      status: 'ACTIVE',
      regulatory_pack_code: 'KE-SASRA-NWDT',
      effective_from: '01-01-2026',
    });
  });

  test('refuses a change with no start date, the same pack, and a second pending one', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.pwani);

    const noStart = await mutate(request, headers, path, { regulatory_pack_code: 'KE-SASRA-DT' });
    expect(noStart.status()).toBe(422);
    expect(((await noStart.json()) as { code: string }).code).toBe(
      'regulatory.binding_effective_from_required',
    );

    const same = await mutate(request, headers, path, {
      regulatory_pack_code: 'KE-SASRA-NWDT',
      effective_from: '01-03-2027',
    });
    expect(same.status()).toBe(422);
    expect(((await same.json()) as { code: string }).code).toBe(
      'regulatory.binding_pack_unchanged',
    );
  });

  test('requests a change that starts after the business date, then refuses a second request', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.pwani);

    const created = await mutate(request, headers, path, {
      regulatory_pack_code: 'KE-SASRA-DT',
      effective_from: '01-03-2027',
    });
    expect(created.status()).toBe(201);
    expect(await created.json()).toMatchObject({
      status: 'PENDING_APPROVAL',
      regulatory_pack_code: 'KE-SASRA-DT',
      effective_from: '01-03-2027',
    });

    const again = await mutate(request, headers, path, {
      regulatory_pack_code: 'KE-SASRA-DT',
      effective_from: '01-04-2027',
    });
    expect(again.status()).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe(
      'regulatory.binding_pending_exists',
    );
  });

  test('approves a pending request, and refuses a second decision on it', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.kilimo);
    const list = (await (await request.get(api(path), { headers })).json()) as {
      items: { id: string }[];
    };
    const bindingId = list.items[0]?.id ?? '';

    const approved = await mutate(request, headers, `${path}/${bindingId}/approve`, {});
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({ id: bindingId, status: 'ACTIVE' });

    const again = await mutate(request, headers, `${path}/${bindingId}/approve`, {});
    expect(again.status()).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe(
      'regulatory.binding_transition_not_allowed',
    );
  });

  test('refuses a rejection with no reason, then rejects with one', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.kilimo);
    const list = (await (await request.get(api(path), { headers })).json()) as {
      items: { id: string }[];
    };
    const bindingId = list.items[0]?.id ?? '';

    const blank = await mutate(request, headers, `${path}/${bindingId}/reject`, { reason: '   ' });
    expect(blank.status()).toBe(422);
    expect(((await blank.json()) as { code: string }).code).toBe(
      'regulatory.binding_reason_invalid',
    );

    const rejected = await mutate(request, headers, `${path}/${bindingId}/reject`, {
      reason: 'The pack does not match the licence.',
    });
    expect(rejected.status()).toBe(200);
    expect(await rejected.json()).toMatchObject({
      status: 'REJECTED',
      decision_reason: 'The pack does not match the licence.',
    });
  });

  test('answers an unknown institution with the binding 404, on the list and on a request', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const unknown = BINDINGS(randomUUID());

    const list = await request.get(api(unknown), { headers });
    expect(list.status()).toBe(404);
    expect(((await list.json()) as { code: string }).code).toBe(
      'regulatory.binding_tenant_not_found',
    );

    const created = await mutate(request, headers, unknown, {
      regulatory_pack_code: 'KE-SASRA-DT',
    });
    expect(created.status()).toBe(404);
    expect(((await created.json()) as { code: string }).code).toBe(
      'regulatory.binding_tenant_not_found',
    );
  });

  test('reads one binding of an institution, and answers an unknown one with the binding 404', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.kilimo);
    const list = (await (await request.get(api(path), { headers })).json()) as {
      items: { id: string }[];
    };
    const bindingId = list.items[0]?.id ?? '';

    const read = await request.get(api(`${path}/${bindingId}`), { headers });
    expect(read.status()).toBe(200);
    expect(await read.json()).toMatchObject({ id: bindingId, status: 'PENDING_APPROVAL' });

    const unknown = await request.get(api(`${path}/${randomUUID()}`), { headers });
    expect(unknown.status()).toBe(404);
    expect(((await unknown.json()) as { code: string }).code).toBe('regulatory.binding_not_found');
  });

  test('refuses a decision on a request the same person made', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.pwani);
    const created = await mutate(request, headers, path, {
      regulatory_pack_code: 'KE-SASRA-DT',
      effective_from: '01-03-2027',
    });
    const bindingId = ((await created.json()) as { id: string }).id;

    const approved = await mutate(request, headers, `${path}/${bindingId}/approve`, {});
    expect(approved.status()).toBe(403);
    expect(((await approved.json()) as { code: string }).code).toBe(
      'regulatory.binding_checker_is_requester',
    );
  });

  test('refuses a request for an institution that is not operating, and keeps its own pending one', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.umoja);
    const list = (await (await request.get(api(path), { headers })).json()) as {
      items: { status: string }[];
    };
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.status).toBe('PENDING_APPROVAL');

    const refused = await mutate(request, headers, path, { regulatory_pack_code: 'KE-SASRA-DT' });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { code: string }).code).toBe(
      'regulatory.binding_tenant_not_operating',
    );
  });

  test('refuses a request on the platform organisation, which cannot take a pack', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const refused = await mutate(request, headers, BINDINGS(IDS.platformOrganisation), {
      regulatory_pack_code: 'KE-SASRA-DT',
    });
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { code: string }).code).toBe(
      'regulatory.binding_platform_organisation',
    );
  });

  test('refuses a start that is not after the business date', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    // The institution's business date is 01-12-2026 (fixed by the scenario): a start that day is not after it.
    const refused = await mutate(request, headers, BINDINGS(TENANT_SCENARIO_IDS.pwani), {
      regulatory_pack_code: 'KE-SASRA-DT',
      effective_from: '01-12-2026',
    });
    expect(refused.status()).toBe(422);
    expect(((await refused.json()) as { code: string }).code).toBe(
      'regulatory.binding_effective_from_not_future',
    );
  });

  test('replays a request with the same key, creating one binding', async ({ request }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.pwani);
    const key = randomUUID();
    const data = { regulatory_pack_code: 'KE-SASRA-DT', effective_from: '01-03-2027' };
    const first = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': key },
      data,
    });
    const replay = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': key },
      data,
    });
    expect(first.status()).toBe(201);
    expect(replay.status()).toBe(201);
    expect(await replay.json()).toEqual(await first.json());

    const list = (await (await request.get(api(path), { headers })).json()) as {
      page: { total_items: number };
    };
    expect(list.page.total_items).toBe(2);
  });

  test('moves the institution to the pack once an initial approval is in force', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'regulatory-bindings',
      null,
      IDS.platformOrganisation,
    );
    const path = BINDINGS(TENANT_SCENARIO_IDS.kilimo);
    const list = (await (await request.get(api(path), { headers })).json()) as {
      items: { id: string }[];
    };
    const bindingId = list.items[0]?.id ?? '';
    const approved = await mutate(request, headers, `${path}/${bindingId}/approve`, {});
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({ effective_from: '01-12-2026' });

    const tenant = (await (
      await request.get(api(`/platform/tenants/${TENANT_SCENARIO_IDS.kilimo}`), { headers })
    ).json()) as { regulatory_pack_code: string };
    expect(tenant.regulatory_pack_code).toBe('KE-SASRA-DT');
  });
});
