import { expect, test } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/authority-limits';

// The seeded `authority-limits` scenario: B (newest proposal, PENDING), C (REJECTED), A (APPROVED).
const LIMIT_A = '18500000-0000-4000-8000-000000000001';
const LIMIT_B = '18500000-0000-4000-8000-000000000002';
const LIMIT_C = '18500000-0000-4000-8000-000000000003';

test.describe('fake API authority limits (platform #508, V63)', () => {
  test('lists the tenant limits newest first, with the stored six-decimal amounts and the page metadata', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'authority-limits', null);
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(200);
    const body = (await response.json()) as { items: { id: string }[] } & Record<string, unknown>;
    expect(body.items.map((item) => item.id)).toEqual([LIMIT_B, LIMIT_C, LIMIT_A]);
    expect(body.items[2]).toEqual({
      id: LIMIT_A,
      subject_type: 'ROLE',
      role_id: IDS.tenantAdminRole,
      user_id: null,
      operation_class: 'JOURNAL_APPROVE',
      currency_code: 'KES',
      max_amount: '250000.000000',
      effective_from: '01-01-2026',
      effective_to: null,
      status: 'APPROVED',
      proposed_by: IDS.checker,
      proposed_at: '2026-07-02T09:00:00Z',
      decided_by: IDS.jane,
      decided_at: '2026-07-03T09:00:00Z',
      decision_reason: null,
      row_version: 1,
    });
    expect(body.page).toEqual({
      number: 0,
      size: 25,
      total_items: 3,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    });
  });

  test('filters by status, subject type and act, and answers an empty page for no match', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'authority-limits', null);
    const pending = (await (
      await request.get(api(`${PATH}?status=PENDING`), { headers })
    ).json()) as { items: { id: string }[] };
    expect(pending.items.map((item) => item.id)).toEqual([LIMIT_B]);

    const roleReverse = (await (
      await request.get(api(`${PATH}?subject_type=ROLE&operation_class=JOURNAL_REVERSE`), {
        headers,
      })
    ).json()) as { items: { id: string }[] };
    expect(roleReverse.items.map((item) => item.id)).toEqual([LIMIT_C]);

    const none = (await (
      await request.get(api(`${PATH}?status=SUPERSEDED`), { headers })
    ).json()) as { items: unknown[]; page: { total_items: number } };
    expect(none.items).toEqual([]);
    expect(none.page.total_items).toBe(0);
  });

  test('refuses an unknown filter value 400 invalid_parameter, and a bad page 400 invalid_parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'authority-limits', null);
    for (const query of [
      'subject_type=TEAM',
      'operation_class=JOURNAL_POST',
      'status=EXPIRED',
      `role_id=not-a-uuid`,
      'page=-1',
      'size=0',
      'size=101',
    ]) {
      const response = await request.get(api(`${PATH}?${query}`), { headers });
      expect(response.status(), query).toBe(400);
      expect(await response.json(), query).toMatchObject({ code: 'invalid_parameter' });
    }
  });

  test('refuses a token without authority_limit.view 403, named, and reads nothing', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'authority-limits-denied', null);
    const list = await request.get(api(PATH), { headers });
    expect(list.status()).toBe(403);
    expect(await list.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: authority_limit.view.',
    });

    // The service checks the view before the lookup, so an unknown id is 403 too, never 404.
    const detail = await request.get(api(`${PATH}/${LIMIT_A}`), { headers });
    expect(detail.status()).toBe(403);
    expect(await detail.json()).toMatchObject({ code: 'forbidden' });
  });

  test('refuses the platform organisation 403 tenant_context_required, once it holds the view', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'authority-limits-platform',
      null,
      IDS.platformOrganisation,
    );
    const response = await request.get(api(PATH), { headers });

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'tenant_context_required',
      detail: 'This route is restricted to non-platform tenant context.',
    });
  });

  test('reads one limit of any status by id, and answers 404 resource_not_found for an unknown id', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'authority-limits', null);
    const one = await request.get(api(`${PATH}/${LIMIT_C}`), { headers });
    expect(one.status()).toBe(200);
    expect(await one.json()).toMatchObject({
      id: LIMIT_C,
      operation_class: 'JOURNAL_REVERSE',
      max_amount: '1000000.500000',
      status: 'REJECTED',
      decided_by: IDS.checker,
      decision_reason: 'Too high for this role.',
    });

    const missing = await request.get(api(`${PATH}/18500000-0000-4000-8000-0000000000ff`), {
      headers,
    });
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'resource_not_found' });
  });

  test('answers an empty tenant with an empty page', async ({ request }) => {
    const headers = await contextFor(request, 'authority-limits-empty', null);
    const response = await request.get(api(PATH), { headers });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      items: [],
      page: { total_items: 0, total_pages: 0 },
    });
  });
});
