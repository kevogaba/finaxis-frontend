'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { rerunKindResponseSchema, type RerunKindOutcome } from './failed-job-contract';

const PATH = '/api/v1/platform/failed-jobs';

const reason = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason to 500 characters or fewer.');
const jobInput = z.object({ idempotencyKey: uuidSchema, jobId: uuidSchema, reason });
const kindInput = z.object({
  idempotencyKey: uuidSchema,
  kind: z.string().min(1).max(100),
  reason,
});

/** What the platform answers when someone else ran the job first (409), or it was cleaned up (404). */
const MOVED_ON = ['conflict', 'resource_not_found'];

/** Queues one failed job again under its own id, with all its retries. */
export async function rerunFailedJob(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(jobInput, formData, (input) =>
    apiPost(`${PATH}/${input.jobId}/rerun`, { reason: input.reason }, input.idempotencyKey),
  );
  if (result.ok || result.code === null || !MOVED_ON.includes(result.code)) return result;
  return {
    ...result,
    formError: 'This job is no longer failed. Refresh the list to see what is left.',
  };
}

export type RerunKindResult =
  ({ ok: true } & RerunKindOutcome) | Extract<ActionResult, { ok: false }>;

/** Queues the failed jobs of one kind again, at most 1,000 a call; the result says if more are left. */
export async function rerunFailedJobKind(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<RerunKindResult> {
  let outcome: RerunKindOutcome = { requeued: 0, more: false };
  const result = await runServerAction(kindInput, formData, async (input) => {
    outcome = rerunKindResponseSchema.parse(
      await apiPost(
        `${PATH}/rerun`,
        { kind: input.kind, reason: input.reason },
        input.idempotencyKey,
      ),
    );
  });
  return result.ok ? { ok: true, ...outcome } : result;
}
