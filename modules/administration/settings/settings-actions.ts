'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiDelete, apiPut } from '@/lib/api/tenant-api';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import {
  AUTO_ADVANCE_KEY,
  AUTO_ADVANCE_NEEDS_PERMISSION,
  EDITABLE_KEYS,
  INVALID_VALUE,
  settingValueProblem,
} from './settings-rules';

// 07's verbatim (business-date-actions.ts:9-16); controller ruling: copy it rather than the brief's transform.
const reason = z
  .string()
  .trim()
  .max(500, 'Keep the reason under 500 characters.')
  .optional()
  .transform((value) => {
    if (!value) return null;
    return value;
  });

// Only the editable keys: second-person checks (a request turns one off), read-only, platform-only and unknown keys never reach the backend.
const baseInput = z.object({ idempotencyKey: z.uuid(), key: z.enum(EDITABLE_KEYS), reason });
const updateInput = baseInput
  .extend({
    value: z.string().trim().min(1, 'Choose a value.').max(500, 'Keep this under 500 characters.'),
  })
  .superRefine((input, ctx) => {
    const problem = settingValueProblem(input.key, input.value);
    if (problem) ctx.addIssue({ code: 'custom', path: ['value'], message: problem });
  });

/** What keeps an institution from taking payments through receipts only, in the platform's order. */
const RECEIPTS_ONLY: readonly Explained[] = [
  [
    'payments.business_day_not_open',
    'The institution has no business date yet, so nothing was turned on. Set it under Business date first.',
  ],
  ['payments.mapping_set_missing', 'Nothing was turned on. Choose the payments mapping set first.'],
  [
    'payments.clearing_not_designated',
    "Nothing was turned on. The payments mapping set's Clearing account has to be the one chosen for money received. Ask whoever keeps the accounts to put that right.",
  ],
  [
    'payments.cut_over_not_ready',
    'Nothing was turned on. The posting rules for entrance fees and for share payments have to take the money from the account for money received, and at least one doesn’t yet. Ask whoever keeps the accounts to change them.',
  ],
  [
    'lifecycle.payments_through_receipts_is_final',
    "Payments go through receipts only, and that can't be turned off again. Reload the page.",
  ],
];

const settingPath = (key: string) => `/api/v1/tenant/settings/${encodeURIComponent(key)}`;
// `reason` only when there is one (contract §D).
const reasonBody = (value: string | null) => (value ? { reason: value } : {});

/** PUT → 200 with the setting. The platform names a refused value (422) and, for turning
 * automatic advance on, a missing `business_date.advance` (403). */
export async function updateSetting(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = explainAll(
    await runServerAction(updateInput, formData, (input) =>
      apiPut(
        settingPath(input.key),
        { value: input.value, ...reasonBody(input.reason) },
        input.idempotencyKey,
      ),
    ),
    RECEIPTS_ONLY,
  );
  if (result.ok) return result;
  if (result.code === 'invalid_operation') {
    return {
      ...result,
      formError: INVALID_VALUE,
      fieldErrors: { ...result.fieldErrors, value: INVALID_VALUE },
    };
  }
  if (
    result.code === 'forbidden' &&
    formData.get('key') === AUTO_ADVANCE_KEY &&
    formData.get('value') === 'true'
  ) {
    return { ...result, formError: AUTO_ADVANCE_NEEDS_PERMISSION };
  }
  return result;
}

/** DELETE → 204; the platform default applies again. */
export async function resetSetting(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(baseInput, formData, (input) =>
      apiDelete(settingPath(input.key), input.idempotencyKey, reasonBody(input.reason)),
    ),
    RECEIPTS_ONLY,
  );
}
