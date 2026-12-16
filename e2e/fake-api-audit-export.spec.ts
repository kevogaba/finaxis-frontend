import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const EXPORT = `${FAKE_API_URL}/api/v1/tenant/audit-events/export`;
const SEEDED = 'occurred_from=2026-09-04T00:00:00Z&occurred_to=2026-09-07T23:59:59Z';

async function tenantHeaders(request: APIRequestContext, scenario = 'default') {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(`${FAKE_API_URL}/api/v1/auth/select-organisation`, {
    headers: authorization,
    data: { organisation_id: IDS.greenfield },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

test.describe('fake API audit export', () => {
  test('streams a CRLF CSV with the platform columns, and audits the export', async ({
    request,
  }) => {
    const headers = await tenantHeaders(request);
    const response = await request.get(`${EXPORT}?${SEEDED}`, { headers });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/csv; charset=UTF-8');
    expect(response.headers()['content-disposition']).toMatch(
      /^attachment; filename="audit-events-\d{2}-\d{2}-\d{4}\.csv"$/,
    );
    const lines = (await response.text()).trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'occurred_at,action,outcome,severity,actor_type,actor_user_id,branch_id,subject_user_id,entity_type,entity_id,request_id',
    );
    expect(lines).toHaveLength(31);
    const audit = await request.get(
      `${FAKE_API_URL}/api/v1/tenant/audit-events?action=audit.export`,
      { headers },
    );
    expect(((await audit.json()) as { items: unknown[] }).items).toHaveLength(1);
  });

  test('names the first missing permission, before validating anything', async ({ request }) => {
    const headers = await tenantHeaders(request, 'audit-no-export');
    const response = await request.get(EXPORT, { headers });
    expect(response.status()).toBe(403);
    expect(((await response.json()) as { detail: string }).detail).toBe(
      'Missing permission: audit.export.',
    );
  });

  test('requires occurred_from and a window of at most 31 days', async ({ request }) => {
    const headers = await tenantHeaders(request);
    for (const query of [
      '',
      'occurred_from=2026-07-01T00:00:00Z&occurred_to=2026-09-07T00:00:00Z',
      'occurred_from=2026-09-08T00:00:00Z&occurred_to=2026-09-07T00:00:00Z',
    ]) {
      const response = await request.get(`${EXPORT}?${query}`, { headers });
      expect(response.status()).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe('invalid_parameter');
    }
  });

  test('refuses, never truncates, past the cap', async ({ request }) => {
    const headers = await tenantHeaders(request, 'audit-export-small-cap');
    const response = await request.get(`${EXPORT}?${SEEDED}`, { headers });
    expect(response.status()).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe('audit.export_too_large');
  });

  test('limits a user to five a minute', async ({ request }) => {
    const headers = await tenantHeaders(request);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await request.get(`${EXPORT}?${SEEDED}`, { headers })).status()).toBe(200);
    }
    expect((await request.get(`${EXPORT}?${SEEDED}`, { headers })).status()).toBe(429);
  });
});
