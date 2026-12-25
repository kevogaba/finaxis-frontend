import { z } from 'zod';

const count = z.number().int().nonnegative();

/**
 * How many accounting approvals wait for the caller (platform `/accounting/approvals/pending-count`),
 * by type. A type the caller may not approve is absent.
 */
export const accountingPendingCountSchema = z
  .object({ by_type: z.record(z.string(), count) })
  .transform(({ by_type }) => ({ byType: by_type }));
