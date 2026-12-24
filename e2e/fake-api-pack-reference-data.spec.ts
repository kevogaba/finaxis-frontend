import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { CHART_TEMPLATE_ID, CHART_TEMPLATE_SIZE } from './fake-api/routes/chart-templates.mts';
import { RETIRED_TEMPLATE_ID } from './fake-api/routes/pack-reference-data.mts';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The platform's reads of a pack's chart templates and reporting lines (platform #523).

const TEMPLATES = '/platform/chart-templates';
const LINES = '/platform/reporting-lines';
const TIER3A = '18000000-0000-4000-8000-000000000001';
const NWDT = '18000000-0000-4000-8000-000000000004';

interface Page<T> {
  items: T[];
  page: { total_items: number };
}

test("lists a pack's templates, by code, and filters them by status", async ({ request }) => {
  const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
  const list = async (query: string) => {
    const response = await request.get(api(`${TEMPLATES}?${query}`), { headers });
    expect(response.status()).toBe(200);
    return ((await response.json()) as Page<{ id: string }>).items.map((item) => item.id);
  };
  expect(await list(`pack_id=${TIER3A}`)).toEqual([RETIRED_TEMPLATE_ID, CHART_TEMPLATE_ID]);
  expect(await list(`pack_id=${TIER3A}&status=RETIRED`)).toEqual([RETIRED_TEMPLATE_ID]);
  expect(await list(`pack_id=${NWDT}`)).toEqual([]);
  expect(await list(`pack_id=${randomUUID()}`)).toEqual([]);
});

test('reads a template, and its accounts in every language', async ({ request }) => {
  const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
  const one = await request.get(api(`${TEMPLATES}/${CHART_TEMPLATE_ID}`), { headers });
  expect(await one.json()).toMatchObject({ pack_id: TIER3A, status: 'ACTIVE', version_number: 1 });

  const accounts = await request.get(api(`${TEMPLATES}/${CHART_TEMPLATE_ID}/accounts?size=1`), {
    headers,
  });
  const page = (await accounts.json()) as Page<{ names: Record<string, string> }>;
  expect(page.page.total_items).toBe(CHART_TEMPLATE_SIZE);
  expect(page.items[0]?.names).toEqual({ en: 'Assets', sw: 'Mali' });

  for (const path of ['', '/accounts']) {
    const missing = await request.get(api(`${TEMPLATES}/${randomUUID()}${path}`), { headers });
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'accounting.chart_template_not_found' });
  }
});

test("lists a pack's lines in force on a date", async ({ request }) => {
  const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
  const total = async (query: string) => {
    const response = await request.get(api(`${LINES}?pack_id=${TIER3A}${query}`), { headers });
    expect(response.status()).toBe(200);
    return ((await response.json()) as Page<unknown>).page.total_items;
  };
  expect(await total('')).toBe(6);
  expect(await total('&scheme=EQUITY_COMPONENT')).toBe(2);
  expect(await total('&as_of=31-12-2025')).toBe(0);
});

test('refuses a bad filter, a page out of range and anyone but the platform', async ({
  request,
}) => {
  const headers = await contextFor(request, 'regulatory-packs', null, IDS.platformOrganisation);
  const refusal = async (path: string, as = headers) => {
    const response = await request.get(api(path), { headers: as });
    return [response.status(), ((await response.json()) as { code: string }).code];
  };
  const invalid = [400, 'invalid_parameter'];
  expect(await refusal(`${TEMPLATES}?status=DRAFT`)).toEqual(invalid);
  expect(await refusal(LINES)).toEqual(invalid);
  expect(await refusal(`${LINES}?pack_id=${TIER3A}&scheme=OTHER`)).toEqual(invalid);
  expect(await refusal(`${LINES}?pack_id=${TIER3A}&as_of=2026-01-01`)).toEqual(invalid);
  expect(await refusal(`${TEMPLATES}?size=101`)).toEqual([422, 'accounting.history_page_invalid']);

  const denied = await contextFor(
    request,
    'regulatory-packs-denied',
    null,
    IDS.platformOrganisation,
  );
  expect(await refusal(TEMPLATES, denied)).toEqual([403, 'forbidden']);
  const tenant = await contextFor(request, 'regulatory-packs-tenant', null);
  expect((await refusal(TEMPLATES, tenant))[0]).toBe(403);
});
