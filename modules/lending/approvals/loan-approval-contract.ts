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
    /** The product of its rules. */
    parentId: row.parent_record_id,
    /** The loan's number, or the name of the product or of the approval rules. */
    label: row.label,
    /** The part that is waived, or why somebody is an insider. */
    kind: row.kind,
    memberId: row.member_id,
    /** `null` for what is decided for the whole institution. */
    branchId: row.branch_id,
    amount: row.amount,
    currencyCode: row.currency_code,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
  }));

/** One request that waits for a decision (platform `/loan-approvals`). */
export type LoanApproval = z.output<typeof pendingApprovalSchema>;
export const loanApprovalPageSchema = pageSchema(pendingApprovalSchema);
export const loanApprovalCountSchema = z.object({ total: z.number().int().nonnegative() });
