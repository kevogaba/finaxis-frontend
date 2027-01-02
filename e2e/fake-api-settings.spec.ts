import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';

const FAKE_API_URL = `http://127.0.0.1:${process.env.FAKE_API_PORT ?? '3199'}`;
const SETTINGS = `${FAKE_API_URL}/api/v1/tenant/settings`;
const INVITES = 'require_maker_checker_for_user_invites';
const ADVANCE = 'business_date_auto_advance_enabled';

async function tenantHeaders(request: APIRequestContext, scenario = 'default') {
  const authorization = { Authorization: `Bearer e2e.${scenario}.${randomUUID()}` };
  const selection = await request.post(`${FAKE_API_URL}/api/v1/auth/select-organisation`, {
    headers: authorization,
    data: { organisation_id: IDS.greenfield },
  });
  const { context_token: contextToken } = (await selection.json()) as { context_token: string };
  return { ...authorization, 'X-Active-Organisation-Context': contextToken };
}

interface Item {
  key: string;
  value: string | null;
  is_default: boolean;
  label: string | null;
  group: string | null;
}

async function list(request: APIRequestContext, headers: Record<string, string>) {
  const response = await request.get(`${SETTINGS}?size=100`, { headers });
  return ((await response.json()) as { items: Item[] }).items;
}

test.describe('fake API tenant settings', () => {
  test("lists the catalogue by key with its metadata, the organisation's currency, and stored extras", async ({
    request,
  }) => {
    const items = await list(request, await tenantHeaders(request));

    // settings.operational is the platform's own row: stored, never listed.
    expect(items.map((item) => item.key)).toEqual([
      'audit_retention_days',
      'base_currency',
      'business_date_auto_advance_enabled',
      'cash_denominations',
      'default_timezone',
      'legacy.operational_profile',
      'member_consent_wording_credit_bureau',
      'member_consent_wording_marketing',
      'member_consent_wording_processing',
      'member_contact_change_notice_enabled',
      'member_exit_signed_request_required',
      'member_exited_retention_years',
      'member_fee_mapping_set_id',
      'member_number_includes_branch_code',
      'member_number_padding',
      'member_number_prefix',
      'payments_mapping_set_id',
      'payments_through_receipts',
      'require_maker_checker_for_branch_creation',
      'require_maker_checker_for_bylaws',
      'require_maker_checker_for_cash_transfers',
      'require_maker_checker_for_checkoff_shortfalls',
      'require_maker_checker_for_core_capital',
      'require_maker_checker_for_deposit_accounts',
      'require_maker_checker_for_deposit_holds',
      'require_maker_checker_for_deposit_interest',
      'require_maker_checker_for_deposit_offsets',
      'require_maker_checker_for_deposit_products',
      'require_maker_checker_for_dividends',
      'require_maker_checker_for_employers',
      'require_maker_checker_for_end_of_day_overrides',
      'require_maker_checker_for_guarantor_forms',
      'require_maker_checker_for_identity_verification',
      'require_maker_checker_for_kyc_reviews',
      'require_maker_checker_for_loan_insiders',
      'require_maker_checker_for_loan_policies',
      'require_maker_checker_for_loan_products',
      'require_maker_checker_for_loan_waivers',
      'require_maker_checker_for_member_applications',
      'require_maker_checker_for_member_changes',
      'require_maker_checker_for_member_exit_cancellation',
      'require_maker_checker_for_member_exit_completion',
      'require_maker_checker_for_member_import',
      'require_maker_checker_for_member_import_verification',
      'require_maker_checker_for_member_payout_accounts',
      'require_maker_checker_for_member_status',
      'require_maker_checker_for_payment_exceptions',
      'require_maker_checker_for_payout_batches',
      'require_maker_checker_for_period_close',
      'require_maker_checker_for_receipt_reversals',
      'require_maker_checker_for_settlement_accounts',
      'require_maker_checker_for_share_offsets',
      'require_maker_checker_for_share_products',
      'require_maker_checker_for_share_reversals',
      'require_maker_checker_for_share_transfers',
      'require_maker_checker_for_suspense_resolutions',
      'require_maker_checker_for_teller_limits',
      'require_maker_checker_for_till_variances',
      'require_maker_checker_for_unclaimed_assets',
      'require_maker_checker_for_user_invites',
    ]);
    const item = (key: string) => items.find((candidate) => candidate.key === key);
    expect(item('base_currency')).toEqual({
      key: 'base_currency',
      value: 'KES',
      value_type: 'CURRENCY',
      sensitive: false,
      platform_admin_only: false,
      // A mirror of the organisation's column, never a default.
      is_default: false,
      label: 'Base currency',
      description:
        "The currency the ledger posts in. Read-only: it mirrors the organisation's base currency and cannot be changed here.",
      group: 'General',
    });
    // Unset, so null rather than masked.
    expect(item('audit_retention_days')).toMatchObject({
      value: null,
      is_default: true,
      group: 'Audit',
    });
    expect(item(INVITES)).toMatchObject({
      value: 'true',
      is_default: true,
      label: 'Require maker-checker for user invitations',
      group: 'Approvals',
    });
    expect(item(ADVANCE)).toMatchObject({
      value: 'false',
      is_default: true,
      group: 'Business date',
    });
    expect(item('default_timezone')).toMatchObject({ value: 'Africa/Nairobi', is_default: false });
    expect(item('legacy.operational_profile')).toMatchObject({
      label: null,
      description: null,
      group: null,
    });
  });

  test('tells every member which decisions need a second person', async ({ request }) => {
    const states = async (scenario: string) => {
      const response = await request.get(`${FAKE_API_URL}/api/v1/tenant/maker-checker-switches`, {
        headers: await tenantHeaders(request, scenario),
      });
      expect(response.status()).toBe(200);
      const body = (await response.json()) as {
        switches: { setting: string; second_person_required: boolean }[];
      };
      return new Map(body.switches.map((each) => [each.setting, each.second_person_required]));
    };
    // Without `settings.view`, and with one of them turned off.
    const alone = await states('employers-alone');
    expect(alone.size).toBe(42);
    expect(alone.get('require_maker_checker_for_employers')).toBe(false);
    expect(alone.get('require_maker_checker_for_bylaws')).toBe(true);
    // Closing a period starts off.
    expect(alone.get('require_maker_checker_for_period_close')).toBe(false);
  });

  test('replays a reset for the same key as an empty 204, and the default applies', async ({
    request,
  }) => {
    const headers = await tenantHeaders(request);
    const key = randomUUID();
    const reset = () =>
      request.delete(`${SETTINGS}/default_timezone`, {
        headers: { ...headers, 'Idempotency-Key': key },
        data: { reason: 'Back to default' },
      });

    const first = await reset();
    const replay = await reset();

    expect(first.status()).toBe(204);
    expect(replay.status()).toBe(204);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.text()).toBe('');
    expect((await list(request, headers)).find((item) => item.key === 'default_timezone')).toEqual(
      expect.objectContaining({ value: null, is_default: true }),
    );
  });

  test('stores a canonical value, replays it, and records a high-severity row for a maker-checker switch', async ({
    request,
  }) => {
    const headers = await tenantHeaders(request);
    const once = { ...headers, 'Idempotency-Key': randomUUID() };
    const put = () =>
      request.put(`${SETTINGS}/${INVITES}`, {
        headers: once,
        data: { value: 'TRUE', reason: 'Two-person team' },
      });

    const written = await put();
    expect(written.status()).toBe(200);
    const body = (await written.json()) as Item;
    expect(body).toMatchObject({ key: INVITES, value: 'true', is_default: false });
    const replay = await put();
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(body);

    const timeZone = await request.put(`${SETTINGS}/default_timezone`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { value: 'Africa/Kampala' },
    });
    expect(await timeZone.json()).toMatchObject({ value: 'Africa/Kampala', is_default: false });

    const audit = await request.get(
      `${FAKE_API_URL}/api/v1/tenant/audit-events?entity_type=ORGANISATION_SETTING&action=settings.update`,
      { headers },
    );
    const rows = (
      (await audit.json()) as {
        items: { resource_id: string; severity: string }[];
      }
    ).items;
    // One row per write (the replay records none), HIGH for the maker-checker switch only.
    expect(rows.map((row) => [row.resource_id, row.severity]).sort()).toEqual([
      ['default_timezone', 'INFO'],
      [INVITES, 'HIGH'],
    ]);
  });

  test('refuses the base currency, a raw offset, a bad value, an unknown key and the platform key', async ({
    request,
  }) => {
    const headers = await tenantHeaders(request);
    const put = (key: string, value: string) =>
      request.put(`${SETTINGS}/${key}`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { value },
      });

    expect(await (await put('base_currency', 'UGX')).json()).toMatchObject({
      status: 422,
      code: 'invalid_operation',
    });
    const reset = await request.delete(`${SETTINGS}/base_currency`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
    });
    expect(await reset.json()).toMatchObject({ status: 422, code: 'invalid_operation' });
    for (const zone of ['+03:00', 'UTC+3', 'Mars/Olympus']) {
      expect(await (await put('default_timezone', zone)).json()).toMatchObject({
        status: 422,
        code: 'invalid_operation',
      });
    }
    expect(await (await put(INVITES, 'yes')).json()).toMatchObject({
      status: 422,
      code: 'invalid_operation',
    });
    expect(await (await put('default_timezone', '  ')).json()).toMatchObject({
      status: 400,
      code: 'validation_failed',
    });
    expect(await (await put('nope', 'x')).json()).toMatchObject({
      status: 422,
      code: 'invalid_operation',
    });
    expect((await put('audit_retention_days', '3650')).status()).toBe(403);
    // Nothing was written.
    const items = await list(request, headers);
    expect(items.find((item) => item.key === 'base_currency')?.value).toBe('KES');
    expect(items.find((item) => item.key === INVITES)?.value).toBe('true');
  });

  test("holds the member-number settings to the catalogue's own rules", async ({ request }) => {
    const headers = await tenantHeaders(request);
    const put = (key: string, value: string) =>
      request.put(`${SETTINGS}/${key}`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { value },
      });
    const items = await list(request, headers);
    expect(items.filter((item) => item.group === 'Members').map((item) => item.value)).toEqual([
      null,
      null,
      null,
      'true',
      'false',
      null,
      null,
      'false',
      '6',
      null,
    ]);

    for (const [key, value] of [
      ['member_number_prefix', 'gf/'],
      ['member_number_prefix', 'ABCDEFG'],
      ['member_number_padding', '0'],
      ['member_number_padding', '13'],
      ['member_exited_retention_years', '6'],
      ['member_exited_retention_years', '101'],
      ['member_fee_mapping_set_id', 'MEMBERSHIP'],
    ] as const) {
      expect((await put(key, value)).status(), `${key}=${value}`).toBe(422);
    }
    expect(await (await put('member_number_prefix', 'GF/')).json()).toMatchObject({
      value: 'GF/',
      value_type: 'STRING',
      is_default: false,
    });
    expect(await (await put('member_number_padding', '+8')).json()).toMatchObject({ value: '8' });
  });

  test('turns automatic advance on only with business_date.advance, and off with settings.update', async ({
    request,
  }) => {
    const headers = await tenantHeaders(request, 'business-date-read-only');
    const put = (value: string) =>
      request.put(`${SETTINGS}/${ADVANCE}`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { value },
      });

    const on = await put('true');
    expect(on.status()).toBe(403);
    expect(await on.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: business_date.advance.',
    });
    expect((await put('false')).status()).toBe(200);

    const admin = await tenantHeaders(request);
    expect(
      (
        await request.put(`${SETTINGS}/${ADVANCE}`, {
          headers: { ...admin, 'Idempotency-Key': randomUUID() },
          data: { value: 'true' },
        })
      ).status(),
    ).toBe(200);
  });
});
