import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

const pendingApprovalSchema = z
  .object({
    type: z.string(),
    record_id: uuidSchema,
    parent_record_id: uuidSchema.nullable(),
    label: z.string().nullable(),
    member_id: uuidSchema.nullable(),
    employer_id: uuidSchema.nullable(),
    branch_id: uuidSchema.nullable(),
    amount: z
      .string()
      .regex(/^-?\d+(\.\d+)?$/)
      .nullable(),
    currency_code: z.string().nullable(),
    requested_by: uuidSchema.nullable(),
    requested_at: instantSchema,
  })
  .transform((row) => ({
    type: row.type,
    recordId: row.record_id,
    /** A difference's till, a reversal's receipt, a claim's item or a file's month. */
    parentId: row.parent_record_id,
    /** The institution's own name or number for it, never a member's name. */
    label: row.label,
    memberId: row.member_id,
    employerId: row.employer_id,
    /** `null` for what is decided for the whole institution. */
    branchId: row.branch_id,
    /** Below zero for a till that was short. */
    amount: row.amount,
    currencyCode: row.currency_code,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
  }));

/** One request that waits for a decision (platform `/payment-approvals`). */
export type PaymentApproval = z.output<typeof pendingApprovalSchema>;

export const paymentApprovalPageSchema = pageSchema(pendingApprovalSchema);

export const paymentApprovalCountSchema = z.object({ total: z.number().int().nonnegative() });
