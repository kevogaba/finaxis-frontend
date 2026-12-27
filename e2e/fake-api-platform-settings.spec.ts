import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, TENANT_SCENARIO_IDS as T } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const api = (path: string) => `${FAKE_API_URL}/api/v1${path}`;
const settings = (tenant: string, key = '') =>
  api(`/platform/tenants/${tenant}/settings${key && `/${key}`}`);
const RETENTION = 'audit_retention_days';

async function signIn(request: APIRequestContext, scenario: string) {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(api('/auth/select-organisation'), {
    headers: authorization,
    data: { organisation_id: IDS.platformOrganisation },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

/** One run, signed in to two of its organisations (the platform's and a tenant's). */
async function twoContexts(request: APIRequestContext, scenario: string, tenant: string) {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const contextFor = async (organisationId: string) => {
    const selection = await request.post(api('/auth/select-organisation'), {
      headers: authorization,
      data: { organisation_id: organisationId },
    });
    const { context_token: token } = (await selection.json()) as { context_token: string };
    return { ...authorization, 'X-Active-Organisation-Context': token };
  };
  return { platform: await contextFor(IDS.platformOrganisation), tenant: await contextFor(tenant) };
}

interface AuditItem {
  action: string;
  severity: string;
  branch_id: string | null;
  resource_id: string | null;
  reason: string | null;
  after_json?: string | null;
}

test.describe('fake API platform tenant settings', () => {
  test('lists only the platform-only keys, raw, with is_default while unset', async ({
    request,
  }) => {
    const headers = await signIn(request, 'platform-tenants');
    const response = await request.get(`${settings(T.pwani)}?size=100`, { headers });
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { items: unknown[] };
    expect(body.items).toEqual([
      expect.objectContaining({
        key: RETENTION,
        value: null,
        value_type: 'INT',
        platform_admin_only: true,
        is_default: true,
        group: 'Audit',
        label: 'Audit retention (days)',
      }),
    ]);
  });

  test('puts, replays a retry, and deletes', async ({ request }) => {
    const headers = await signIn(request, 'platform-tenants');
    const key = randomUUID();
    const put = () =>
      request.put(settings(T.pwani, RETENTION), {
        headers: { ...headers, 'Idempotency-Key': key },
        data: { value: ' 3000 ', reason: 'Regulator' },
      });
    const first = await put();
    expect(first.status()).toBe(200);
    expect(await first.json()).toMatchObject({ value: '3000', is_default: false });
    expect((await put()).headers()['idempotency-replayed']).toBe('true');
    const read = await request.get(settings(T.pwani, RETENTION), { headers });
    expect(await read.json()).toMatchObject({ value: '3000', is_default: false });

    const del = await request.delete(settings(T.pwani, RETENTION), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
    });
    expect(del.status()).toBe(204);
    const after = await request.get(settings(T.pwani, RETENTION), { headers });
    expect(await after.json()).toMatchObject({ value: null, is_default: true });
  });

  test("audits a platform write as settings.update in the tenant's log, with no branch", async ({
    request,
  }) => {
    const headers = await twoContexts(request, 'multi-org', IDS.greenfield);
    const put = await request.put(settings(IDS.greenfield, RETENTION), {
      headers: { ...headers.platform, 'Idempotency-Key': randomUUID() },
      data: { value: '3000', reason: 'Regulator' },
    });
    expect(put.status()).toBe(200);

    const log = await request.get(
      `${api('/tenant/audit-events')}?action=settings.update&size=100`,
      { headers: headers.tenant },
    );
    const { items } = (await log.json()) as { items: AuditItem[] };
    expect(items).toEqual([
      expect.objectContaining({
        action: 'settings.update',
        severity: 'INFO',
        branch_id: null,
        resource_id: RETENTION,
        reason: 'Regulator',
      }),
    ]);
  });

  test('audits turning the period-close check on as HIGH, and refuses turning it off at once', async ({
    request,
  }) => {
    const headers = await twoContexts(request, 'multi-org', IDS.greenfield);
    const setting = api('/tenant/settings/require_maker_checker_for_period_close');
    const write = (method: 'PUT' | 'DELETE', data: Record<string, string>) =>
      request.fetch(setting, {
        method,
        headers: { ...headers.tenant, 'Idempotency-Key': randomUUID() },
        data,
      });
    // Already off, so storing `false` changes nothing it guards.
    expect((await write('PUT', { value: 'false' })).status()).toBe(200);
    expect((await write('PUT', { value: 'true', reason: 'Policy' })).status()).toBe(200);
    for (const refused of [await write('PUT', { value: 'false' }), await write('DELETE', {})]) {
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({
        code: 'lifecycle.maker_checker_switch_needs_approval',
      });
    }
    const log = await request.get(`${api('/tenant/audit-events')}?action=settings.update`, {
      headers: headers.tenant,
    });
    const { items } = (await log.json()) as { items: AuditItem[] };
    expect(items.map((item) => [item.resource_id, item.severity])).toEqual([
      ['require_maker_checker_for_period_close', 'HIGH'],
      ['require_maker_checker_for_period_close', 'HIGH'],
    ]);
  });

  test('binds the body before the gate, and pages before the tenant is looked up', async ({
    request,
  }) => {
    const headers = await signIn(request, 'platform-tenants-no-settings');
    // A blank value is 400 even for a caller the gate would refuse (403).
    const blank = await request.put(settings(T.pwani, RETENTION), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { value: ' ' },
    });
    expect(blank.status()).toBe(400);
    const allowed = await signIn(request, 'platform-tenants');
    expect((await request.get(`${settings(T.pwani)}?size=0`, { headers: allowed })).status()).toBe(
      400,
    );
    expect(
      (
        await request.get(`${settings('16000000-0000-4000-8000-0000000000ff')}?size=0`, {
          headers: allowed,
        })
      ).status(),
    ).toBe(400);
  });

  test('refuses what the platform refuses', async ({ request }) => {
    const headers = await signIn(request, 'platform-tenants');
    const put = (tenant: string, key: string, value: string) =>
      request.put(settings(tenant, key), {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { value },
      });
    // 2555 to 36500 only, whole days.
    for (const value of ['2554', '36501', 'abc', '30.5']) {
      expect((await put(T.pwani, RETENTION, value)).status()).toBe(422);
    }
    expect((await put(T.pwani, RETENTION, '2555')).status()).toBe(200);
    expect((await put(T.pwani, RETENTION, '36500')).status()).toBe(200);
    // Not a platform-only key: 422; an unknown tenant: 404; a tenant that is not ACTIVE: 409.
    expect((await put(T.pwani, 'default_timezone', 'UTC')).status()).toBe(422);
    expect((await put('16000000-0000-4000-8000-0000000000ff', RETENTION, '3000')).status()).toBe(
      404,
    );
    expect((await put(T.kilimo, RETENTION, '3000')).status()).toBe(409);
    const protectedOrg = await put(IDS.platformOrganisation, RETENTION, '3000');
    expect(protectedOrg.status()).toBe(409);
    expect(((await protectedOrg.json()) as { code: string }).code).toBe(
      'lifecycle.platform_organisation_protected',
    );
    expect((await request.get(settings(T.pwani, 'default_timezone'), { headers })).status()).toBe(
      422,
    );
  });

  test('is refused to a platform caller without tenant_setting.manage_platform', async ({
    request,
  }) => {
    const headers = await signIn(request, 'platform-tenants-no-settings');
    expect((await request.get(settings(T.pwani), { headers })).status()).toBe(403);
  });
});
