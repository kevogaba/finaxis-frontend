'use server';

import { redirect } from 'next/navigation';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import {
  bindingDecisionSchema,
  bindingRejectionSchema,
  bindingRequestSchema,
  requestBody,
} from './binding-form-rules';

const RECORDS = '/platform-admin/tenants';

/** The refusals that name a field of the request form: a start date, or the pack. */
const FIELD_OF_CODE: Readonly<Record<string, 'effectiveFrom' | 'packCode'>> = {
  'regulatory.binding_effective_from_required': 'effectiveFrom',
  'regulatory.binding_effective_from_not_allowed': 'effectiveFrom',
  'regulatory.binding_effective_from_not_future': 'effectiveFrom',
  'regulatory.binding_starts_before_predecessor': 'effectiveFrom',
  'regulatory.binding_dates_overlap': 'effectiveFrom',
  'regulatory.binding_pack_not_found': 'packCode',
  'regulatory.binding_pack_retired': 'packCode',
  'regulatory.binding_market_mismatch': 'packCode',
  'regulatory.binding_pack_unchanged': 'packCode',
};

/**
 * A named refusal of a request lands on the field it belongs to, with the same text the alert
 * shows. The form-level failure stays too, so the alert still names it.
 */
function namedOnField(result: ActionResult): ActionResult {
  if (result.ok) return result;
  const field = result.code === null ? undefined : FIELD_OF_CODE[result.code];
  if (field === undefined) return result;
  return { ...result, fieldErrors: { ...result.fieldErrors, [field]: result.formError } };
}

/**
 * Requests a binding for the institution. The history opens on success (the redirect is rethrown by
 * runServerAction); a refusal is named by its code, and a start date or pack refusal lands on its field.
 */
export async function requestRegulatoryBinding(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(bindingRequestSchema, formData, async (input) => {
    await apiPost(
      `/api/v1/platform/tenants/${input.tenantId}/regulatory-bindings`,
      requestBody(input),
      input.idempotencyKey,
    );
    // Rethrown by runServerAction (unstable_rethrow): the requester lands on the history.
    redirect(`${RECORDS}/${input.tenantId}/regulatory-pack`);
  });
  return namedOnField(result);
}

/** Approves a pending binding another person requested; it comes into force. */
export async function approveRegulatoryBinding(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(bindingDecisionSchema, formData, (input) =>
    apiPost(
      `/api/v1/platform/tenants/${input.tenantId}/regulatory-bindings/${input.bindingId}/approve`,
      {},
      input.idempotencyKey,
    ),
  );
}

/** Rejects a pending binding with the checker's reason; the institution stays on its pack. */
export async function rejectRegulatoryBinding(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(bindingRejectionSchema, formData, (input) =>
    apiPost(
      `/api/v1/platform/tenants/${input.tenantId}/regulatory-bindings/${input.bindingId}/reject`,
      { reason: input.reason },
      input.idempotencyKey,
    ),
  );
}
