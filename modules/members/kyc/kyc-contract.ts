import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * A member's periodic KYC reviews and their standing (platform #546, ADR 0062 W4 and D10). Every
 * enum stays a plain string, as the record's do.
 */
const reviewSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    due_on: businessDateSchema,
    status: z.string(),
    completed_on: businessDateSchema.nullable(),
    outcome: z.string().nullable(),
    submitted_by: uuidSchema.nullable(),
    submitted_at: instantSchema.nullable(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    return_reason: z.string().nullable(),
    row_version: z.number().int(),
  })
  .transform((review) => ({
    id: review.id,
    memberId: review.member_id,
    dueOn: review.due_on,
    status: review.status,
    completedOn: review.completed_on,
    outcome: review.outcome,
    submittedBy: review.submitted_by,
    submittedAt: review.submitted_at,
    decidedBy: review.decided_by,
    decidedAt: review.decided_at,
    returnReason: review.return_reason,
    rowVersion: review.row_version,
  }));

export type KycReview = z.output<typeof reviewSchema>;

export const kycReviewPageSchema = pageSchema(reviewSchema);

const queuedSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    member_number: z.string().nullable(),
    display_name: z.string(),
    due_on: businessDateSchema,
    overdue: z.boolean(),
    status: z.string(),
    submitted_by: uuidSchema.nullable(),
    submitted_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((review) => ({
    id: review.id,
    memberId: review.member_id,
    memberNumber: review.member_number,
    displayName: review.display_name,
    dueOn: review.due_on,
    overdue: review.overdue,
    status: review.status,
    submittedBy: review.submitted_by,
    submittedAt: review.submitted_at,
    rowVersion: review.row_version,
  }));

export type QueuedReview = z.output<typeof queuedSchema>;

export const queuedReviewPageSchema = pageSchema(queuedSchema);

export const standingSchema = z
  .object({
    status: z.string(),
    kyc_current: z.boolean(),
    kyc_due_on: businessDateSchema.nullable(),
    restrictions: z.array(z.string()),
    mandate: z
      .object({
        mandate_rule: z.string().nullable(),
        required_signatories: z.number().int().nullable(),
        counted_signatories: z.number().int(),
        mandate_satisfied: z.boolean(),
      })
      .transform((mandate) => ({
        rule: mandate.mandate_rule,
        required: mandate.required_signatories,
        counted: mandate.counted_signatories,
        satisfied: mandate.mandate_satisfied,
      }))
      .nullable(),
  })
  .transform((standing) => ({
    status: standing.status,
    kycCurrent: standing.kyc_current,
    kycDueOn: standing.kyc_due_on,
    restrictions: standing.restrictions,
    mandate: standing.mandate,
  }));

export type MemberStanding = z.output<typeof standingSchema>;

/** Whether a member may guarantee a loan (platform #550). It says nothing of an amount. */
export const guarantorSchema = z.object({ eligible: z.boolean(), reasons: z.array(z.string()) });

export type GuarantorEligibility = z.output<typeof guarantorSchema>;
