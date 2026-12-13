'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { apiDelete, apiPut } from '@/lib/api/tenant-api';
import { isInstitutionId } from './institution-id';
import {
  RETENTION_KEY,
  RETENTION_MAX_DAYS,
  RETENTION_MIN_DAYS,
  RETENTION_OUT_OF_RANGE,
  SETTINGS_NEED_ACTIVE,
} from './platform-setting-rules';

/** BG-29: the reserved platform organisation is no institution, so no action can target it. */
const resetInput = z.object({
  idempotencyKey: z.uuid(),
  tenantId: z.string().refine(isInstitutionId, 'Choose an institution.'),
  reason: z.string().trim().max(500, 'Keep the reason under 500 characters.').optional(),
});
const updateInput = resetInput.extend({
  value: z
    .string()
    .trim()
    .regex(/^\d+$/, RETENTION_OUT_OF_RANGE)
    .refine(
      (days) => Number(days) >= RETENTION_MIN_DAYS && Number(days) <= RETENTION_MAX_DAYS,
      RETENTION_OUT_OF_RANGE,
    ),
});

const settingPath = (tenantId: string) =>
  `/api/v1/platform/tenants/${tenantId}/settings/${RETENTION_KEY}`;
// `reason` only when there is one (contract §D).
const reasonBody = (reason: string | undefined) => (reason ? { reason } : {});

/** A 409 is a tenant that is not ACTIVE (the platform's own check, before any value is read). */
const explainWrite = (result: ActionResult) => explain(result, 'conflict', SETTINGS_NEED_ACTIVE);

/** PUT → 200 with the setting. A 422 is a value outside 2555 to 36500. */
export async function updatePlatformSetting(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(updateInput, formData, (input) =>
    apiPut(
      settingPath(input.tenantId),
      { value: input.value, ...reasonBody(input.reason) },
      input.idempotencyKey,
    ),
  );
  return explain(explainWrite(result), 'invalid_operation', RETENTION_OUT_OF_RANGE, {
    value: RETENTION_OUT_OF_RANGE,
  });
}

/** DELETE → 204; the key is unset, so the platform keeps the institution's audit trail for good. */
export async function resetPlatformSetting(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainWrite(
    await runServerAction(resetInput, formData, (input) =>
      apiDelete(settingPath(input.tenantId), input.idempotencyKey, reasonBody(input.reason)),
    ),
  );
}
