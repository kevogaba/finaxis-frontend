import { describe, expect, it } from 'vitest';
import { configurationChangePageSchema } from './configuration-change-contract';

const CHANGE = {
  id: '7d1c0e2a-3b4c-4d5e-8f60-718293a4b5c6',
  occurred_at: '2026-09-07T07:59:00Z',
  actor_type: 'USER',
  actor_user_id: '55555555-5555-4555-8555-555555555555',
  approved_by: null,
  branch_id: null,
  module: 'lifecycle',
  entity_type: 'TENANT_SETTING',
  entity_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  table_affected: 'organisation_setting',
  column_affected: 'value',
  change_kind: 'MODIFY',
  old_value_json: '"30"',
  new_value_json: '"60"',
  value_masked: false,
  request_id: 'req-1',
};

describe('configuration change contract', () => {
  it('maps a page of snake_case items to camelCase', () => {
    const page = configurationChangePageSchema.parse({
      items: [CHANGE],
      page: {
        number: 0,
        size: 25,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items).toEqual([
      {
        id: CHANGE.id,
        occurredAt: CHANGE.occurred_at,
        actorType: 'USER',
        actorUserId: CHANGE.actor_user_id,
        approvedBy: null,
        branchId: null,
        module: 'lifecycle',
        entityType: 'TENANT_SETTING',
        entityId: CHANGE.entity_id,
        tableAffected: 'organisation_setting',
        columnAffected: 'value',
        changeKind: 'MODIFY',
        oldValueJson: '"30"',
        newValueJson: '"60"',
        valueMasked: false,
        requestId: 'req-1',
      },
    ]);
    expect(page.page.totalItems).toBe(1);
  });

  it('refuses an unknown change kind shape it cannot read', () => {
    expect(() =>
      configurationChangePageSchema.parse({
        items: [{ ...CHANGE, value_masked: 'yes' }],
        page: {
          number: 0,
          size: 25,
          total_items: 1,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
      }),
    ).toThrow();
  });
});
