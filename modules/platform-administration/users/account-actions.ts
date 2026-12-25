'use server';

import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { getCurrentContextProfile } from '@/auth/context-service';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { apiPatch, apiPost } from '@/lib/api/tenant-api';
import { isPhoneNumber, PHONE_INVALID } from '@/lib/phone';
import { uuidSchema } from '@/lib/api/wire';
import {
  ACCOUNT_CHANGED,
  CONFIRM_USERNAME_MISMATCH,
  DISPLAY_NAME_MAX,
  DISPLAY_NAME_MIN,
  DISPLAY_NAME_RANGE,
  OWN_ACCOUNT,
  OWN_ACCOUNT_CODE,
  PROFILE_EDIT_REFUSED,
  PROFILE_UNCHANGED,
  PROFILE_UNCHANGED_CODE,
} from './account-rules';

const idempotencyKey = z.uuid();
const accountInput = z.object({ idempotencyKey, userId: uuidSchema });
const requiredReason = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason under 500 characters.');
// No `|| null` transform: a trimmed '' is falsy, so a blank reason still sends `{}`.
const optionalReason = z
  .string()
  .trim()
  .max(500, 'Keep the reason under 500 characters.')
  .optional();
// CRITICAL (Ruling 5): the username typed back. A UX guard; the permission is the gate.
const deactivateInput = accountInput
  .extend({
    reason: requiredReason,
    username: z.string().min(1),
    confirmUsername: z.string().trim(),
  })
  .refine((input) => input.confirmUsername === input.username, {
    path: ['confirmUsername'],
    error: CONFIRM_USERNAME_MISMATCH,
  });

/** Ruling 6, BG-35: suspending or deactivating your own account would end every session, and
 * deactivating it can't be undone. A hand-crafted request is refused too, before any call. */
async function refuseOwnAccount(userId: string): Promise<void> {
  const selected = await getCurrentContextProfile();
  // Fail closed: without a resolved profile we can't tell whose account this is, so a lost session
  // or a stale context reaches the redirect before any call.
  if (selected.kind !== 'resolved') {
    throw new BackendApiError(403, { code: 'invalid_active_tenant_context' });
  }
  if (selected.profile.user_id.toLowerCase() === userId) {
    throw new BackendApiError(409, { code: OWN_ACCOUNT_CODE });
  }
}

function transition(
  path: 'suspend' | 'reactivate' | 'deactivate',
  schema: z.ZodType<{ idempotencyKey: string; userId: string; reason?: string }>,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(schema, formData, async (input) => {
    const userId = input.userId.toLowerCase();
    if (path !== 'reactivate') await refuseOwnAccount(userId);
    return apiPost(
      `/api/v1/platform/users/${userId}/${path}`,
      input.reason ? { reason: input.reason } : {},
      input.idempotencyKey,
    );
  });
}

function explainAccount(result: ActionResult): ActionResult {
  return explain(explain(result, OWN_ACCOUNT_CODE, OWN_ACCOUNT), 'conflict', ACCOUNT_CHANGED);
}

/** ACTIVE only (contract §E.2): the account is suspended in every institution. */
export async function suspendAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAccount(
    await transition('suspend', accountInput.extend({ reason: requiredReason }), formData),
  );
}

/** SUSPENDED only. The body is required, so a blank reason sends `{}` (contract §D). */
export async function reactivateAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAccount(
    await transition('reactivate', accountInput.extend({ reason: optionalReason }), formData),
  );
}

/** ACTIVE only; permanent (§F) and the role assignments go with it (§G). */
export async function deactivateAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAccount(await transition('deactivate', deactivateInput, formData));
}

const profileInput = accountInput
  .extend({
    displayName: z
      .string()
      .trim()
      .min(DISPLAY_NAME_MIN, DISPLAY_NAME_RANGE)
      .max(DISPLAY_NAME_MAX, DISPLAY_NAME_RANGE),
    // Blank means "leave the phone": the platform can replace a phone but never clear it.
    phone: z.string().trim(),
    // The values the dialog opened with: only a field that differs from its own is sent.
    currentDisplayName: z.string(),
    currentPhone: z.string(),
  })
  .superRefine(({ phone, currentPhone }, context) => {
    // A stored phone left alone is not sent, so an old one that wouldn't pass stops no other change.
    if (phone === '' || phone === currentPhone || isPhoneNumber(phone)) return;
    context.addIssue({ code: 'custom', path: ['phone'], message: PHONE_INVALID });
  });

/** Edit profile (BG-17, `PATCH /platform/users/{id}`, `user.update` + `user.view`): an absent field
 * stays as it is, so only what changed is sent. A blank phone is never sent (`null` is read as
 * absent, so a phone can't be cleared), and a form saved unchanged sends nothing (an empty body is
 * a 422). The platform answers 422 `invalid_operation` for a DEACTIVATED or ARCHIVED account, or
 * when the body names no field. Your own account is editable. */
export async function updateProfile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(profileInput, formData, async (input) => {
    const body = {
      ...(input.displayName === input.currentDisplayName.trim()
        ? {}
        : { display_name: input.displayName }),
      ...(input.phone === '' || input.phone === input.currentPhone
        ? {}
        : { phone_e164: input.phone }),
    };
    if (Object.keys(body).length === 0) {
      throw new BackendApiError(422, { code: PROFILE_UNCHANGED_CODE });
    }
    await apiPatch(
      `/api/v1/platform/users/${input.userId.toLowerCase()}`,
      body,
      input.idempotencyKey,
    );
  });
  return explain(
    explain(result, PROFILE_UNCHANGED_CODE, PROFILE_UNCHANGED),
    'invalid_operation',
    PROFILE_EDIT_REFUSED,
  );
}
