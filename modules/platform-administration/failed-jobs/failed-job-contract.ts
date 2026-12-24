import { z } from 'zod';
import { pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The background jobs whose retries have ended, across all institutions
 * (`/api/v1/platform/failed-jobs`, platform ADR 0063 decision 13). A job carries none of its data:
 * only what kind of work it is and a safe failure code or exception class name.
 */
export const failedJobSchema = z
  .object({
    id: uuidSchema,
    kind: z.string(),
    failure: z.string(),
    failed_at: z.iso.datetime({ offset: true }),
    failures: z.number().int().nonnegative(),
  })
  .transform((job) => ({
    id: job.id,
    kind: job.kind,
    failure: job.failure,
    failedAt: job.failed_at,
    failures: job.failures,
  }));

export type FailedJob = z.output<typeof failedJobSchema>;

export const failedJobPageSchema = pageSchema(failedJobSchema);

/** What running a whole kind again did. `more`: the call's limit was reached, so some may be left. */
export const rerunKindResponseSchema = z.object({
  requeued: z.number().int().nonnegative(),
  more: z.boolean(),
});

export type RerunKindOutcome = z.output<typeof rerunKindResponseSchema>;
