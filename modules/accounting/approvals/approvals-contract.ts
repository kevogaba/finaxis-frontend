import { z } from 'zod';
import { actorRefSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * How many accounting approvals wait for the caller (platform `/accounting/approvals/pending-count`).
 */
export const accountingPendingCountSchema = z.object({
  total: z.number().int().nonnegative(),
});

const pendingApprovalSchema = z
  .object({
    type: z.string(),
    record_id: uuidSchema,
    parent_record_id: uuidSchema.nullish(),
    label: z.string(),
    submitted_by: actorRefSchema,
    submitted_at: instantSchema,
    branch_id: uuidSchema.nullable(),
  })
  .transform((row) => ({
    type: row.type,
    recordId: row.record_id,
    /** The period of a close request or the rule of a version; absent from an older platform (AG-65). */
    parentId: row.parent_record_id ?? null,
    label: row.label,
    /** Who submitted it last; `null` when they are not a member of the institution. */
    submittedBy: row.submitted_by,
    submittedAt: row.submitted_at,
    branchId: row.branch_id,
  }));

/** One record waiting for the caller's decision (platform `/accounting/approvals`). */
export type PendingApproval = z.output<typeof pendingApprovalSchema>;

export const pendingApprovalPageSchema = pageSchema(pendingApprovalSchema);
