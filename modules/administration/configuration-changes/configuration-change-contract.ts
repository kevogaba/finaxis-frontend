import { z } from 'zod';
import { instantSchema, pageSchema } from '@/lib/api/wire';

const nullableString = z.string().nullable();

/**
 * One configuration change (`GET /api/v1/tenant/configuration-changes`, platform #504, ADR 0060
 * D9): one row per changed column. Each side is JSON text; `null` on a side the change kind does
 * not have, and the mask when `value_masked`.
 */
const configurationChangeSchema = z
  .object({
    id: z.string(),
    occurred_at: instantSchema,
    actor_type: z.string(),
    actor_user_id: nullableString,
    approved_by: nullableString,
    branch_id: nullableString,
    module: z.string(),
    entity_type: z.string(),
    entity_id: z.string(),
    table_affected: z.string(),
    column_affected: z.string(),
    change_kind: z.string(),
    old_value_json: nullableString,
    new_value_json: nullableString,
    value_masked: z.boolean(),
    request_id: nullableString,
  })
  .transform((change) => ({
    id: change.id,
    occurredAt: change.occurred_at,
    actorType: change.actor_type,
    actorUserId: change.actor_user_id,
    approvedBy: change.approved_by,
    branchId: change.branch_id,
    module: change.module,
    entityType: change.entity_type,
    entityId: change.entity_id,
    tableAffected: change.table_affected,
    columnAffected: change.column_affected,
    changeKind: change.change_kind,
    oldValueJson: change.old_value_json,
    newValueJson: change.new_value_json,
    valueMasked: change.value_masked,
    requestId: change.request_id,
  }));

export type ConfigurationChange = z.output<typeof configurationChangeSchema>;

export const configurationChangePageSchema = pageSchema(configurationChangeSchema);
