'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';

const BASE = '/api/v1/tenant/business-date/overrides';

const reason = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason under 500 characters.');
const askInput = z.object({ idempotencyKey: z.uuid(), reason });
const actInput = z.object({ idempotencyKey: z.uuid(), overrideId: uuidSchema });

/** Asks to end the open day although some of its checks fail. The platform notes which. */
export async function askToEndDay(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(askInput, formData, (input) =>
    apiPost(BASE, { reason: input.reason }, input.idempotencyKey),
  );
}

export async function approveOverride(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(actInput, formData, (input) =>
    apiPost(`${BASE}/${input.overrideId}/approve`, {}, input.idempotencyKey),
  );
}

export async function rejectOverride(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(actInput.extend({ reason }), formData, (input) =>
    apiPost(`${BASE}/${input.overrideId}/reject`, { reason: input.reason }, input.idempotencyKey),
  );
}

export async function withdrawOverride(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(actInput, formData, (input) =>
    apiPost(`${BASE}/${input.overrideId}/withdraw`, {}, input.idempotencyKey),
  );
}
