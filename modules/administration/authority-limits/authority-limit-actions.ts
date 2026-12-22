'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { authorityLimitSchema } from './authority-limit-contract';
import { authorityLimitProposalSchema, proposalBody } from './authority-limit-form-rules';

const PATH = '/api/v1/tenant/authority-limits';
const RECORDS = '/admin/authority-limits';

const idempotencyKey = z.uuid();

const reasonSchema = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason under 500 characters.');

/**
 * Proposes a limit: the form's fields, the institution's functional currency (rendered by the page,
 * and the platform checks it is the functional one), and the form's key. The new limit's record
 * opens on success; a refusal is named by its code (`lib/api/problem.ts`).
 */
export async function proposeAuthorityLimit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(authorityLimitProposalSchema, formData, async (input) => {
    const created = authorityLimitSchema.parse(
      await apiPost(PATH, proposalBody(input), input.idempotencyKey),
    );
    // Rethrown by runServerAction (unstable_rethrow): the proposer lands on the record it made.
    redirect(`${RECORDS}/${created.id}`);
  });
}

const decisionInput = z.object({ idempotencyKey, limitId: uuidSchema });

/** Approves a PENDING limit another person proposed; the platform supersedes the one it follows. */
export async function approveAuthorityLimit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.limitId}/approve`, {}, input.idempotencyKey),
  );
}

/** Rejects a PENDING limit with the checker's reason. */
export async function rejectAuthorityLimit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput.extend({ reason: reasonSchema }), formData, (input) =>
    apiPost(`${PATH}/${input.limitId}/reject`, { reason: input.reason }, input.idempotencyKey),
  );
}

/** Withdraws a PENDING limit; the platform allows only its proposer to do so. */
export async function withdrawAuthorityLimit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.limitId}/withdraw`, {}, input.idempotencyKey),
  );
}
