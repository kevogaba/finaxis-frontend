import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { FILE_LAYOUT_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/payment-file-profiles';

interface Wire {
  id: string;
  code: string;
  status: string;
  layout: Record<string, unknown> | null;
  row_version: number;
}

async function profiles(request: APIRequestContext, scenario: ScenarioName = 'payments') {
  const headers = await contextFor(request, scenario, null);
  const get = (path = '') => request.get(api(`${PATH}${path}`), { headers });
  const post = (path: string, data: Record<string, unknown>, key: string = randomUUID()) =>
    request.post(api(`${PATH}${path}`), { headers: { ...headers, 'Idempotency-Key': key }, data });
  const codes = async (query: string) =>
    ((await (await get(query)).json()) as { items: Wire[] }).items.map(({ code }) => code);
  return { get, post, codes };
}

type Answer = Awaited<ReturnType<APIRequestContext['get']>>;
const refusal = async (response: Answer) => [
  response.status(),
  ((await response.json()) as { code: string }).code,
];
const wire = async (response: Answer) => (await response.json()) as Wire;

const column = (meaning: string, header: string | null, position: number | null = null) => ({
  meaning,
  header,
  position,
  text: null,
});
const LAYOUT = {
  columns: [column('BOOKED_DATE', 'Date'), column('REFERENCE', 'Ref'), column('AMOUNT', 'Amount')],
  delimiter: 'COMMA',
  encoding: 'UTF_8',
  has_header: true,
  skip_lines: 0,
  footer_lines: 0,
  date_format: 'dd/MM/yyyy',
  decimal_separator: '.',
  group_separator: ',',
  direction: 'SIGNED',
  in_codes: [],
  out_codes: [],
  accepted_statuses: [],
};
const profile = (over: Record<string, unknown> = {}) => ({
  code: 'NEW_BANK',
  name: 'New bank',
  kind: 'STATEMENT',
  format: 'CSV',
  layout: LAYOUT,
  ...over,
});

test.describe('fake API payment file profiles (platform #568, V113)', () => {
  test('lists by code, by kind and by status, and reads one', async ({ request }) => {
    const { codes, get } = await profiles(request);
    expect(await codes('')).toHaveLength(6);
    expect(await codes('?kind=STATEMENT&status=ACTIVE')).toEqual([
      'SAMPLE_BANK_CAMT',
      'SAMPLE_BANK_CSV',
    ]);
    expect(await refusal(await get('?kind=OTHER'))).toEqual([400, 'invalid_parameter']);
    expect(await wire(await get(`/${FILE_LAYOUT_IDS.standard}`))).toMatchObject({
      code: 'SAMPLE_BANK_CAMT',
      layout: null,
    });
    expect(await refusal(await get(`/${randomUUID()}`))).toEqual([404, 'resource_not_found']);
  });

  test('creates one, once per code and key', async ({ request }) => {
    const { post } = await profiles(request);
    const key = randomUUID();
    const created = await post('', profile(), key);
    expect(created.status()).toBe(201);
    const { id } = await wire(created);
    expect((await wire(await post('', profile(), key))).id).toBe(id);
    expect(await refusal(await post('', profile()))).toEqual([
      409,
      'payments.file_profile_code_taken',
    ]);
  });

  test('refuses a layout that could not be read', async ({ request }) => {
    const { post } = await profiles(request);
    const layouts = [
      null,
      { ...LAYOUT, columns: LAYOUT.columns.slice(1) },
      { ...LAYOUT, direction: 'TWO_COLUMNS' },
      { ...LAYOUT, date_format: null },
      { ...LAYOUT, group_separator: '.' },
      { ...LAYOUT, has_header: false },
      { ...LAYOUT, columns: [...LAYOUT.columns, column('STATUS', 'State')] },
    ];
    for (const layout of layouts) {
      expect(await refusal(await post('', profile({ layout })))).toEqual([
        422,
        'payments.file_profile_layout_invalid',
      ]);
    }
    expect(await refusal(await post('', profile({ code: 'new bank' })))).toEqual([
      422,
      'payments.code_invalid',
    ]);
    expect(
      (await post('', profile({ code: 'STANDARD', format: 'MT940', layout: null }))).status(),
    ).toBe(201);
  });

  test('retires one that no account uses, and only once', async ({ request }) => {
    const { post } = await profiles(request);
    const retire = (id: string) => post(`/${id}/retire`, {});
    expect((await wire(await retire(FILE_LAYOUT_IDS.schedule))).status).toBe('RETIRED');
    expect(await refusal(await retire(FILE_LAYOUT_IDS.schedule))).toEqual([
      409,
      'payments.file_profile_retired',
    ]);
    expect(await refusal(await retire(FILE_LAYOUT_IDS.statement))).toEqual([
      409,
      'payments.file_profile_in_use',
    ]);
  });

  test('is read with the view, and changed with its own permission', async ({ request }) => {
    const reader = await profiles(request, 'payments-reader');
    expect((await reader.get()).status()).toBe(200);
    expect(await refusal(await reader.post('', profile()))).toEqual([403, 'forbidden']);
    const none = await profiles(request, 'shares');
    expect(await refusal(await none.get())).toEqual([403, 'forbidden']);
  });
});
