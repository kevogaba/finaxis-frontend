import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

const pendingApprovalSchema = z
  .object({
    type: z.string(),
    record_id: uuidSchema,
    parent_record_id: uuidSchema.nullable(),
    label: z.string().nullable(),
    kind: z.string().nullable(),
    member_id: uuidSchema.nullable(),
    branch_id: uuidSchema.nullable(),
    amount: z.string().nullable(),
    currency_code: z.string(),
    requested_by: uuidSchema.nullable(),
    requested_at: instantSchema,
  })
  .transform((row) => ({
    type: row.type,
    recordId: row.record_id,
    /** The account, or the product of rules and of yearly interest. */
    parentId: row.parent_record_id,
    /** The account's number or the product's name, never a member's name. */
    label: row.label,
    /** What is asked of an account. */
    kind: row.kind,
    memberId: row.member_id,
    /** `null` for what is decided for the whole institution. */
    branchId: row.branch_id,
    amount: row.amount,
    currencyCode: row.currency_code,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
  }));

/** One request that waits for a decision (platform `/deposits/approvals`). */
export type DepositApproval = z.output<typeof pendingApprovalSchema>;

export const depositApprovalPageSchema = pageSchema(pendingApprovalSchema);

export const depositApprovalCountSchema = z.object({ total: z.number().int().nonnegative() });
