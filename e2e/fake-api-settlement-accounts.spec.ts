import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { FILE_LAYOUT_IDS, IDS, SETTLEMENT_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/settlement-accounts';
const PROPOSAL = {
  code: 'CHEQUES',
  name: 'Cheques being cleared',
  kind: 'CHEQUE_CLEARING',
  branch_id: IDS.headOffice,
  mapping_set_id: SETTLEMENT_IDS.chequeSet,
  account_number: '0012 3456',
};

async function client(request: APIRequestContext, scenario: ScenarioName = 'payments') {
  const headers = await contextFor(request, scenario, null);
  const send = async (method: 'GET' | 'POST' | 'PUT', path: string, data?: unknown) => {
    const response = await request.fetch(api(`${PATH}${path}`), {
      method,
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  const refusal = async (...call: Parameters<typeof send>) => {
    const { status, body } = await send(...call);
    return [status, body.code];
  };
  return { send, refusal };
}

test.describe('fake API settlement accounts (platform #568, V113)', () => {
  test('lists them by code and by status, in the wire shape', async ({ request }) => {
    const { send, refusal } = await client(request);
    const codes = async (query = '') =>
      ((await send('GET', query)).body.items as { code: string }[]).map(({ code }) => code);
    expect(await codes()).toEqual([
      'CHEQUES_OUT',
      'MAIN_BANK',
      'MOBILE_FLOAT',
      'OLD_BANK',
      'SECOND_BANK',
    ]);
    expect(await codes('?status=PENDING')).toEqual(['SECOND_BANK']);
    expect(await refusal('GET', '?status=OPEN')).toEqual([400, 'invalid_parameter']);
    expect((await send('GET', `/${SETTLEMENT_IDS.bank}`)).body).toMatchObject({
      account_number_masked: '********4821',
      currency_code: 'KES',
      float_minimum: '50000.00',
      statement_expected: true,
      self_approved: false,
    });
    expect(await refusal('GET', `/${randomUUID()}`)).toEqual([404, 'resource_not_found']);
  });

  test('takes a proposal, masks its number, and checks it in the platform’s order', async ({
    request,
  }) => {
    const { send, refusal } = await client(request);
    const propose = (over: Record<string, unknown> = {}) =>
      refusal('POST', '', { ...PROPOSAL, ...over });
    expect(await propose({ code: 'cheques' })).toEqual([422, 'payments.code_invalid']);
    expect(await propose({ account_number: '12' })).toEqual([
      422,
      'payments.settlement_account_invalid',
    ]);
    expect(await propose({ mapping_set_id: randomUUID() })).toEqual([
      404,
      'accounting.mapping_set_not_found',
    ]);
    expect(await propose({ mapping_set_id: SETTLEMENT_IDS.feesSet })).toEqual([
      422,
      'payments.settlement_account_not_mapped',
    ]);
    expect(await propose({ branch_id: randomUUID() })).toEqual([
      422,
      'payments.settlement_account_branch_not_active',
    ]);
    expect(await propose({ statement_expected: true })).toEqual([
      422,
      'payments.settlement_account_invalid',
    ]);
    expect(await propose({ float_minimum: '10', float_maximum: '9' })).toEqual([
      422,
      'payments.settlement_account_invalid',
    ]);
    expect(await propose({ statement_profile_id: FILE_LAYOUT_IDS.payouts })).toEqual([
      422,
      'payments.file_profile_not_usable',
    ]);
    expect(await propose({ mapping_set_id: SETTLEMENT_IDS.bankSet })).toEqual([
      409,
      'payments.settlement_account_gl_account_taken',
    ]);
    // A closed account keeps its code; a rejected one gives it back.
    expect(await propose({ code: 'OLD_BANK' })).toEqual([
      409,
      'payments.settlement_account_code_taken',
    ]);
    const made = await send('POST', '', { ...PROPOSAL, code: 'CHEQUES_OUT' });
    expect(made).toMatchObject({
      status: 201,
      body: { status: 'PENDING', account_number_masked: '*****3456', proposed_by: IDS.jane },
    });
  });

  test('is decided by a second person', async ({ request }) => {
    const other = await client(request);
    const pending = `/${SETTLEMENT_IDS.pending}`;
    expect(await other.refusal('POST', `${pending}/withdraw`, {})).toEqual([
      403,
      'payments.settlement_account_not_proposer',
    ]);
    expect(await other.refusal('POST', `${pending}/reject`, { reason: ' ' })).toEqual([
      422,
      'payments.reason_required',
    ]);
    expect((await other.send('POST', `${pending}/approve`, {})).body).toMatchObject({
      status: 'APPROVED',
      self_approved: false,
      decided_by: IDS.jane,
    });
    expect(await other.refusal('POST', `${pending}/approve`, {})).toEqual([
      409,
      'payments.settlement_account_not_pending',
    ]);

    const own = await client(request, 'payments-own-pending');
    for (const act of ['approve', 'reject']) {
      const body = act === 'reject' ? { reason: 'Wrong branch.' } : {};
      expect(await own.refusal('POST', `${pending}/${act}`, body)).toEqual([
        403,
        'payments.settlement_account_self_decision',
      ]);
    }
    expect((await own.send('POST', `${pending}/withdraw`, {})).body.status).toBe('WITHDRAWN');

    const alone = await client(request, 'payments-self-approval');
    expect((await alone.send('POST', `${pending}/approve`, {})).body).toMatchObject({
      status: 'APPROVED',
      self_approved: true,
    });
  });

  test('changes the settings of an account in use, and closes it for good', async ({ request }) => {
    const { send, refusal } = await client(request);
    const bank = `/${SETTLEMENT_IDS.bank}`;
    const settings = { row_version: 1, name: 'Collections', statement_expected: false };
    expect(await refusal('PUT', `${bank}/settings`, { ...settings, row_version: 0 })).toEqual([
      409,
      'payments.settlement_account_stale',
    ]);
    expect((await send('PUT', `${bank}/settings`, settings)).body).toMatchObject({
      name: 'Collections',
      statement_profile_id: null,
      float_minimum: null,
      row_version: 2,
    });
    expect((await send('POST', `${bank}/close`, {})).body.status).toBe('CLOSED');
    expect(await refusal('PUT', `${bank}/settings`, { ...settings, row_version: 3 })).toEqual([
      409,
      'payments.settlement_account_not_approved',
    ]);
  });

  test('refuses who lacks the permission', async ({ request }) => {
    const { send, refusal } = await client(request, 'payments-reader');
    expect((await send('GET', '')).status).toBe(200);
    expect(await refusal('POST', '', PROPOSAL)).toEqual([403, 'forbidden']);
    expect(await refusal('POST', `/${SETTLEMENT_IDS.bank}/close`, {})).toEqual([403, 'forbidden']);
  });
});
