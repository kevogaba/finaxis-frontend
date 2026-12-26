'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { isGuardedSwitch } from './switch-request-rules';

const PATH = '/api/v1/tenant/maker-checker-switch-requests';

const reason = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason to 500 characters.');
const switchInput = z.object({
  idempotencyKey: z.uuid(),
  key: z.string().refine(isGuardedSwitch, 'This setting is not one of these checks.'),
});
const requestInput = z.object({ idempotencyKey: z.uuid(), requestId: uuidSchema });

/** Turns a second-person check on, which applies at once. */
export async function turnSwitchOn(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(switchInput, formData, ({ key, idempotencyKey }) =>
    apiPut(`/api/v1/tenant/settings/${key}`, { value: 'true' }, idempotencyKey),
  );
}

/** Asks for a second-person check to be turned off, which somebody else decides. */
export async function askSwitchOff(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(switchInput.extend({ reason }), formData, (input) =>
    apiPost(PATH, { setting: input.key, reason: input.reason }, input.idempotencyKey),
  );
}

const decide = (act: 'approve' | 'withdraw', formData: FormData) =>
  runServerAction(requestInput, formData, ({ requestId, idempotencyKey }) =>
    apiPost(`${PATH}/${requestId}/${act}`, {}, idempotencyKey),
  );

/** Turns the check off, by somebody other than who asked. */
export async function approveSwitchOff(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('approve', formData);
}

/** Refuses the request: the check stays on. */
export async function rejectSwitchOff(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(requestInput.extend({ reason }), formData, (input) =>
    apiPost(`${PATH}/${input.requestId}/reject`, { reason: input.reason }, input.idempotencyKey),
  );
}

/** Takes back a request, by who asked. */
export async function withdrawSwitchOff(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('withdraw', formData);
}
