'use server';

import { redirect } from 'next/navigation';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { dataKeyRotationSchema, kekRewrapSchema, type KekRewrapOutcome } from './data-key-contract';
import {
  destroyRequestSchema,
  rewrapRequestSchema,
  rotateRequestSchema,
} from './data-key-form-rules';

const RECORDS = '/platform-admin/tenants';

/**
 * Rotates the institution's data key. A success lands on the key tab with the new and the retired
 * version named (the redirect is rethrown by runServerAction, as the binding request's is); a refusal
 * is named by its code in the form alert. The idempotency key is the dialog's, minted when it opened.
 */
export async function rotateDataKey(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(rotateRequestSchema, formData, async (input) => {
    const rotation = await apiPost(
      `/api/v1/platform/tenants/${input.tenantId}/data-keys/rotate`,
      { reason: input.reason },
      input.idempotencyKey,
    );
    const parsed = dataKeyRotationSchema.parse(rotation);
    redirect(
      `${RECORDS}/${input.tenantId}/data-keys?rotated=${parsed.version}&previous=${parsed.previousVersion}`,
    );
  });
}

/** Destroys a retired version for good. The platform refuses it while any item is still under it. */
export async function destroyDataKeyVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(destroyRequestSchema, formData, (input) =>
    apiPost(
      `/api/v1/platform/tenants/${input.tenantId}/data-keys/${input.version}/destroy`,
      { reason: input.reason },
      input.idempotencyKey,
    ),
  );
}

export type RewrapResult = ({ ok: true } & KekRewrapOutcome) | Extract<ActionResult, { ok: false }>;

/** Re-wraps one batch of every institution's keys; the result says how many are left. */
export async function rewrapDataKeys(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<RewrapResult> {
  let outcome: KekRewrapOutcome = { rewrapped: 0, remaining: 0 };
  const result = await runServerAction(rewrapRequestSchema, formData, async (input) => {
    outcome = kekRewrapSchema.parse(
      await apiPost(
        '/api/v1/platform/data-keys/kek-rewrap',
        { reason: input.reason },
        input.idempotencyKey,
      ),
    );
  });
  if (result.ok) return { ok: true, ...outcome };
  if (result.code !== 'data_keys.unavailable') return result;
  return {
    ...result,
    formError:
      'This batch was not re-wrapped, because a key-encryption key could not be used. The platform team must check that the current and earlier keys are configured, then try again.',
  };
}
