import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const PLATFORM = `${FAKE_API_URL}/api/v1/platform`;

interface Items {
  items: { id: string; action: string; subject_user_id: string | null }[];
  page: { total_items: number };
}

async function operator(request: APIRequestContext, scenario = 'platform-records') {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(`${FAKE_API_URL}/api/v1/auth/select-organisation`, {
    headers: authorization,
    data: { organisation_id: IDS.platformOrganisation },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

test.describe('fake API platform audit (BG-06)', () => {
  test("reads the platform's own log, and one institution's", async ({ request }) => {
    const headers = await operator(request);
    const own = (await (
      await request.get(`${PLATFORM}/audit-events`, { headers })
    ).json()) as Items;
    expect(own.items.map((item) => item.action)).toEqual(['user_account.suspend', 'user.update']);
    expect(own.items[0]?.subject_user_id).not.toBeNull();

    const acme = (await (
      await request.get(`${PLATFORM}/tenants/${IDS.acme}/audit-events`, { headers })
    ).json()) as Items;
    expect(acme.page.total_items).toBe(3);

    const unknown = await request.get(
      `${PLATFORM}/tenants/00000000-0000-4000-8000-0000000000ff/audit-events`,
      { headers },
    );
    expect(unknown.status()).toBe(200);
    expect(((await unknown.json()) as Items).items).toEqual([]);
  });

  test('applies the search filters, and refuses actor_subject', async ({ request }) => {
    const headers = await operator(request);
    const denied = (await (
      await request.get(`${PLATFORM}/tenants/${IDS.acme}/audit-events?outcome=DENIED`, {
        headers,
      })
    ).json()) as Items;
    expect(denied.items.map((item) => item.action)).toEqual(['api.access_denied']);

    const subject = await request.get(`${PLATFORM}/audit-events?actor_subject=kc-1`, { headers });
    expect(subject.status()).toBe(400);
  });

  test('reads one platform row, and nothing of a tenant', async ({ request }) => {
    const headers = await operator(request);
    const own = (await (
      await request.get(`${PLATFORM}/audit-events`, { headers })
    ).json()) as Items;
    const id = own.items[0]?.id ?? '';
    const detail = await request.get(`${PLATFORM}/audit-events/${id}`, { headers });
    expect(detail.status()).toBe(200);
    expect(((await detail.json()) as { action: string }).action).toBe('user_account.suspend');

    const acme = (await (
      await request.get(`${PLATFORM}/tenants/${IDS.acme}/audit-events`, { headers })
    ).json()) as Items;
    const tenantRow = await request.get(`${PLATFORM}/audit-events/${acme.items[0]?.id ?? ''}`, {
      headers,
    });
    expect(tenantRow.status()).toBe(404);
  });

  test('needs audit.view in the platform organisation, and refuses a tenant caller', async ({
    request,
  }) => {
    const missing = await request.get(`${PLATFORM}/audit-events`, {
      headers: await operator(request, 'platform-records-no-audit'),
    });
    expect(missing.status()).toBe(403);
    expect(((await missing.json()) as { detail: string }).detail).toBe(
      'Missing permission: audit.view.',
    );

    const authorization = { Authorization: `Bearer e2e.default.${randomUUID()}` };
    const selection = await request.post(`${FAKE_API_URL}/api/v1/auth/select-organisation`, {
      headers: authorization,
      data: { organisation_id: IDS.greenfield },
    });
    const { context_token: token } = (await selection.json()) as { context_token: string };
    const tenant = await request.get(`${PLATFORM}/audit-events`, {
      headers: { ...authorization, 'X-Active-Organisation-Context': token },
    });
    expect(tenant.status()).toBe(403);
    expect(((await tenant.json()) as { code: string }).code).toBe('platform_context_required');
  });
});
