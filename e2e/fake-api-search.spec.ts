import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const SEARCH = `${FAKE_API_URL}/api/v1/tenant/search`;

async function tenantHeaders(request: APIRequestContext, scenario = 'roles') {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(`${FAKE_API_URL}/api/v1/auth/select-organisation`, {
    headers: authorization,
    data: { organisation_id: IDS.greenfield },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

test.describe('fake API tenant search', () => {
  test('returns the four groups, matching names case-insensitively', async ({ request }) => {
    const headers = await tenantHeaders(request);
    const response = await request.get(`${SEARCH}?q=GRA`, { headers });
    expect(response.status()).toBe(200);
    const body = (await response.json()) as Record<string, { label: string }[]>;
    expect(body.users?.map((hit) => hit.label)).toContain('Grace Achieng');
    expect(body.memberships?.map((hit) => hit.label)).toContain('Grace Achieng');
    expect(Object.keys(body).sort()).toEqual(['branches', 'memberships', 'roles', 'users']);
  });

  test('checks q before anything else', async ({ request }) => {
    const headers = await tenantHeaders(request);
    for (const q of ['', 'g', 'x'.repeat(65), 'ab%00']) {
      const response = await request.get(`${SEARCH}?q=${q}`, { headers });
      expect(response.status(), q).toBe(400);
    }
  });
});
