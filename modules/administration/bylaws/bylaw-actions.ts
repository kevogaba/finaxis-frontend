'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { bylawVersionSchema } from './bylaw-contract';
import { bylawProposalSchema, proposalBody } from './bylaw-form-rules';

const PATH = '/api/v1/tenant/bylaws';

/** Proposes a whole version. The new version's record opens on success. */
export async function proposeBylaws(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(bylawProposalSchema, formData, async (input) => {
    const created = bylawVersionSchema.parse(
      await apiPost(PATH, proposalBody(input), input.idempotencyKey),
    );
    // Rethrown by runServerAction (unstable_rethrow).
    redirect(`/admin/bylaws/${created.id}`);
  });
}

const decisionInput = z.object({ idempotencyKey: z.uuid(), versionId: uuidSchema });

const rejectionInput = decisionInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason under 500 characters.'),
});

/** Approves a PENDING version another person proposed; the platform supersedes the one before it. */
export async function approveBylaws(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.versionId}/approve`, {}, input.idempotencyKey),
  );
}

/** Rejects a PENDING version with the checker's reason. */
export async function rejectBylaws(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(rejectionInput, formData, (input) =>
    apiPost(`${PATH}/${input.versionId}/reject`, { reason: input.reason }, input.idempotencyKey),
  );
}

/** Withdraws a PENDING version; the platform allows only its proposer to. */
export async function withdrawBylaws(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(decisionInput, formData, (input) =>
    apiPost(`${PATH}/${input.versionId}/withdraw`, {}, input.idempotencyKey),
  );
}
