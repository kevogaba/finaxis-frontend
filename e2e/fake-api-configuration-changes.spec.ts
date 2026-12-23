import { expect, test } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const CHANGES = '/tenant/configuration-changes';
const MISSING_VIEW = 'Missing permission: config_change.view.';
const SETTING_NEW = 'c1000000-0000-4000-8000-000000000001';
const SETTING_MASKED = 'c1000000-0000-4000-8000-000000000002';
const GL_ADD = 'c1000000-0000-4000-8000-000000000003';
const RULE = 'c1000000-0000-4000-8000-000000000004';
const CLOSURE = 'c1000000-0000-4000-8000-000000000005';
const BINDING = 'c1000000-0000-4000-8000-000000000006';
const NULL_OLD = 'c1000000-0000-4000-8000-000000000007';
const BINDING_ADD = 'c1000000-0000-4000-8000-000000000008';
const WHOLE_INSTITUTION = IDS.greenfield;

interface ChangeItem {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  approved_by: string | null;
  entity_type: string;
  column_affected: string;
  change_kind: string;
  old_value_json: string | null;
  new_value_json: string | null;
  value_masked: boolean;
}

test.describe('fake API configuration changes (platform #504, V60)', () => {
  test('lists the log newest first with the wire shape, and pages the envelope', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes', null);
    const body = (await (await request.get(api(CHANGES), { headers })).json()) as {
      items: ChangeItem[];
      page: Record<string, unknown>;
    };
    expect(body.items.map((item) => item.id)).toEqual([
      SETTING_NEW,
      SETTING_MASKED,
      GL_ADD,
      RULE,
      CLOSURE,
      BINDING_ADD,
      BINDING,
      NULL_OLD,
    ]);
    expect(body.page).toEqual({
      number: 0,
      size: 25,
      total_items: 8,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    });
    expect(body.items[0]).toEqual({
      id: SETTING_NEW,
      occurred_at: '2026-09-07T06:00:00Z',
      actor_type: 'USER',
      actor_user_id: IDS.jane,
      approved_by: null,
      branch_id: null,
      module: 'lifecycle',
      entity_type: 'TENANT_SETTING',
      entity_id: WHOLE_INSTITUTION,
      table_affected: 'organisation_setting',
      column_affected: 'audit_retention_days',
      change_kind: 'MODIFY',
      old_value_json: '"2555"',
      new_value_json: '"3650"',
      value_masked: false,
      request_id: 'req-config-1',
    });
  });

  test('serves a sensitive value as the mask on both sides, with value_masked, and no approver on a setting', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes', null);
    const body = (await (await request.get(api(CHANGES), { headers })).json()) as {
      items: ChangeItem[];
    };
    expect(body.items.find((item) => item.id === SETTING_MASKED)).toMatchObject({
      column_affected: 'webhook_signing_secret',
      old_value_json: '"***REDACTED***"',
      new_value_json: '"***REDACTED***"',
      value_masked: true,
      approved_by: null,
    });
    // The closure and the binding were approved by a second person.
    expect(body.items.find((item) => item.id === CLOSURE)).toMatchObject({
      approved_by: IDS.checker,
      old_value_json: '"PENDING"',
    });
    expect(body.items.find((item) => item.id === BINDING)).toMatchObject({
      entity_type: 'ORGANISATION_REGULATORY_BINDING',
      approved_by: IDS.checker,
    });
  });

  test('serves an ADD with no old side, and a JSON null old value as the text null', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes', null);
    const body = (await (await request.get(api(CHANGES), { headers })).json()) as {
      items: ChangeItem[];
    };
    expect(body.items.find((item) => item.id === GL_ADD)).toMatchObject({
      change_kind: 'ADD',
      old_value_json: null,
      new_value_json: '"Cash at bank"',
    });
    expect(body.items.find((item) => item.id === NULL_OLD)).toMatchObject({
      old_value_json: 'null',
      new_value_json: 'true',
    });
  });

  test('filters by entity type and actor, and by an occurred window (from inclusive, to exclusive)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes', null);
    const ids = async (query: string) =>
      (
        (await (await request.get(api(`${CHANGES}?${query}`), { headers })).json()) as {
          items: ChangeItem[];
        }
      ).items.map((item) => item.id);

    expect(await ids('entity_type=GL_ACCOUNT')).toEqual([GL_ADD]);
    expect(await ids('entity_type=TENANT_SETTING')).toEqual([
      SETTING_NEW,
      SETTING_MASKED,
      NULL_OLD,
    ]);
    // Same instant: the id, descending, puts the later id first.
    expect(await ids('entity_type=ORGANISATION_REGULATORY_BINDING')).toEqual([
      BINDING_ADD,
      BINDING,
    ]);
    expect(await ids(`actor_id=${IDS.jane}`)).toHaveLength(8);
    expect(await ids(`actor_id=${IDS.checker}`)).toEqual([]);
    // from is inclusive (04 Sep 00:00 takes the 04 Sep 11:45 row); to is exclusive: the row at
    // exactly 06 Sep 09:30 is out, and the 03 Sep row is before the window.
    expect(
      await ids('occurred_from=2026-09-04T00%3A00%3A00Z&occurred_to=2026-09-06T09%3A30%3A00Z'),
    ).toEqual([GL_ADD, RULE]);
  });

  test('refuses bad paging as validation_failed, an inverted window or bad entity type as invalid_parameter, each on its field', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes', null);
    const refused = async (query: string) => {
      const response = await request.get(api(`${CHANGES}?${query}`), { headers });
      return {
        status: response.status(),
        body: (await response.json()) as Record<string, unknown>,
      };
    };

    for (const query of ['page=-1', 'size=0', 'size=101']) {
      const { status, body } = await refused(query);
      expect(status, query).toBe(400);
      expect(body, query).toMatchObject({ code: 'validation_failed' });
    }

    const inverted = await refused(
      'occurred_from=2026-09-10T00%3A00%3A00Z&occurred_to=2026-09-01T00%3A00%3A00Z',
    );
    expect(inverted.status).toBe(400);
    expect(inverted.body).toMatchObject({
      code: 'invalid_parameter',
      violations: [{ field: 'occurred_to', code: 'invalid_parameter' }],
    });

    const badType = await refused('entity_type=bad%20type');
    expect(badType.status).toBe(400);
    expect(badType.body).toMatchObject({
      code: 'invalid_parameter',
      violations: [{ field: 'entity_type', code: 'invalid_parameter' }],
    });
  });

  test('refuses without config_change.view, naming it, before it reads a bad parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'configuration-changes-denied', null);
    const response = await request.get(api(`${CHANGES}?page=-1`), { headers });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'forbidden', detail: MISSING_VIEW });
  });

  test('answers an empty log with an empty page', async ({ request }) => {
    const headers = await contextFor(request, 'configuration-changes-empty', null);
    expect(await (await request.get(api(CHANGES), { headers })).json()).toMatchObject({
      items: [],
      page: { total_items: 0 },
    });
  });
});
