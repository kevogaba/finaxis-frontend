'use server';

import { redirect } from 'next/navigation';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { dataKeyRotationSchema } from './data-key-contract';
import { rotateRequestSchema } from './data-key-form-rules';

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
