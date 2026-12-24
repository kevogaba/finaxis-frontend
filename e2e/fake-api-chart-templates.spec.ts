import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { CHART_TEMPLATE_ID, CHART_TEMPLATE_SIZE } from './fake-api/routes/chart-templates.mts';
import { chartAdoptionSeedId, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The chart template routes of the fake API (platform #523 at d157449), at the API level.

const TEMPLATES = '/accounting/chart-templates';
const ADOPTIONS = '/accounting/chart-template-adoptions';
const REJECTED = chartAdoptionSeedId(1);
const PENDING = chartAdoptionSeedId(2);

type Headers = Record<string, string>;
const as = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const post = (
  request: APIRequestContext,
  headers: Headers,
  path: string,
  data: unknown = {},
  key: string = randomUUID(),
) =>
  request.post(api(`${ADOPTIONS}${path}`), {
    headers: { ...headers, 'Idempotency-Key': key },
    data,
  });
const asked = { chart_template_id: CHART_TEMPLATE_ID, language_code: 'en' };

async function expectProblem(response: APIResponse, status: number, code: string) {
  expect([response.status(), ((await response.json()) as { code: string }).code]).toEqual([
    status,
    `accounting.${code}`,
  ]);
}

test.describe('fake API chart templates', () => {
  test('previews the accounts in one language, and refuses another', async ({ request }) => {
    const headers = await as(request, 'chart-template-as-accountant');
    const accounts = (language: string) =>
      request.get(
        api(`${TEMPLATES}/${CHART_TEMPLATE_ID}/accounts?language_code=${language}&size=1`),
        { headers },
      );
    const body = (await (await accounts('sw')).json()) as {
      items: { names: Record<string, string> }[];
      page: { total_items: number };
    };
    expect(body.items[0]?.names).toEqual({ sw: 'Mali' });
    expect(body.page.total_items).toBe(CHART_TEMPLATE_SIZE);
    await expectProblem(await accounts('fr'), 422, 'chart_template_language_unavailable');
    await expectProblem(
      await request.get(api(`${TEMPLATES}/${REJECTED}/accounts?language_code=en`), { headers }),
      404,
      'chart_template_not_found',
    );
  });

  test('offers nothing in a run without a template', async ({ request }) => {
    const headers = await as(request, 'accounting-as-accountant');
    const body = (await (await request.get(api(TEMPLATES), { headers })).json()) as {
      items: unknown[];
    };
    expect(body.items).toEqual([]);
  });

  test('takes one request at a time, replays its key, and only its maker withdraws it', async ({
    request,
  }) => {
    const headers = await as(request, 'chart-template-as-accountant');
    const key = randomUUID();
    const first = await post(request, headers, '', asked, key);
    expect(first.status()).toBe(201);
    const { id } = (await first.json()) as { id: string };
    expect(
      (
        (await (await post(request, headers, '', asked, key)).json()) as typeof asked & {
          id: string;
        }
      ).id,
    ).toBe(id);
    await expectProblem(
      await post(request, headers, '', asked),
      409,
      'chart_template_adoption_exists',
    );
    expect((await post(request, headers, `/${id}/withdraw`)).status()).toBe(200);
    await expectProblem(
      await post(request, headers, `/${id}/withdraw`),
      409,
      'chart_template_adoption_not_pending',
    );
    expect((await post(request, headers, '', asked)).status()).toBe(201);
  });

  test('refuses a request once the chart has an account', async ({ request }) => {
    const headers = await as(request, 'chart-template-started');
    await expectProblem(await post(request, headers, '', asked), 409, 'chart_not_empty');
  });

  test('an approval creates every account, active, and happens once', async ({ request }) => {
    const headers = await as(request, 'chart-template-as-approver');
    const approved = await post(request, headers, `/${PENDING}/approve`);
    expect(await approved.json()).toMatchObject({
      status: 'APPROVED',
      account_count: CHART_TEMPLATE_SIZE,
    });
    const chart = (await (
      await request.get(api('/accounting/gl-accounts?size=100'), { headers })
    ).json()) as { items: { status: string }[] };
    expect(chart.items).toHaveLength(CHART_TEMPLATE_SIZE);
    expect(new Set(chart.items.map((account) => account.status))).toEqual(new Set(['ACTIVE']));
    await expectProblem(
      await post(request, headers, `/${PENDING}/approve`),
      409,
      'chart_template_adoption_not_pending',
    );
  });

  test('a rejection needs a reason, before the request is looked up', async ({ request }) => {
    const headers = await as(request, 'chart-template-as-approver');
    await expectProblem(
      await post(request, headers, `/${CHART_TEMPLATE_ID}/reject`, {}),
      422,
      'chart_template_adoption_reason_required',
    );
    const rejected = await post(request, headers, `/${PENDING}/reject`, { reason: 'Not yet' });
    expect(await rejected.json()).toMatchObject({ status: 'REJECTED', status_reason: 'Not yet' });
  });

  test('asks for the code each act names', async ({ request }) => {
    const headers = await as(request, 'chart-template-as-approver');
    expect((await post(request, headers, '', asked)).status()).toBe(403);
    expect((await post(request, headers, `/${PENDING}/withdraw`)).status()).toBe(403);
  });
});
