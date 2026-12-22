'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { businessCalendarClosureSchema } from './business-calendar-contract';
import {
  closureProposalSchema,
  closureReasonSchema,
  proposalBody,
} from './business-calendar-form-rules';

const PATH = '/api/v1/tenant/business-calendar/closures';
const RECORDS = '/admin/business-calendar/closures';

const idempotencyKey = z.uuid();

/**
 * Proposes a closure: the form's fields and its key. The new closure's record opens on success; a
 * refusal is named by its code (`lib/api/problem.ts`), never by its detail.
 */
export async function proposeClosure(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(closureProposalSchema, formData, async (input) => {
    const created = businessCalendarClosureSchema.parse(
      await apiPost(PATH, proposalBody(input), input.idempotencyKey),
    );
    // Rethrown by runServerAction (unstable_rethrow): the proposer lands on the record it made.
    redirect(`${RECORDS}/${created.id}`);
  });
}

const decisionInput = z.object({ idempotencyKey, closureId: uuidSchema });

/** Approves a PENDING closure another person proposed. */
export async function approveClosure(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.closureId}/approve`, {}, input.idempotencyKey),
  );
}

/** Rejects a PENDING closure with the checker's reason. */
export async function rejectClosure(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput.extend({ reason: closureReasonSchema }), formData, (input) =>
    apiPost(`${PATH}/${input.closureId}/reject`, { reason: input.reason }, input.idempotencyKey),
  );
}

/** Withdraws a PENDING closure; the platform allows only its proposer to do so. */
export async function withdrawClosure(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.closureId}/withdraw`, {}, input.idempotencyKey),
  );
}

/** Cancels an APPROVED closure before its date, with the checker's reason. */
export async function cancelClosure(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput.extend({ reason: closureReasonSchema }), formData, (input) =>
    apiPost(`${PATH}/${input.closureId}/cancel`, { reason: input.reason }, input.idempotencyKey),
  );
}
