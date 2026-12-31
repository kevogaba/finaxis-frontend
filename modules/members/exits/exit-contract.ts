import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * A member's exit (platform #548, ADR 0062 D10): from the day it is recorded until somebody
 * completes or cancels it. Every enum stays a plain string, as the record's do.
 */
const cancellationShape = {
  requested_by: uuidSchema,
  requested_at: instantSchema,
  reason: z.string().nullable(),
};

const exitSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    kind: z.string(),
    status: z.string(),
    notice_given_on: businessDateSchema,
    effective_on: businessDateSchema,
    days_remaining: z.number().int().nullable(),
    /** Not on a platform from before deposits (#600). */
    refund_due_on: businessDateSchema.nullable().default(null),
    previous_status: z.string(),
    death_record_document_id: uuidSchema.nullable(),
    signed_form_document_id: uuidSchema.nullable(),
    resolution_reference: z.string().nullable(),
    missing_evidence: z.array(z.string()),
    clearance: z.array(z.object({ product: z.string(), reasons: z.array(z.string()) })),
    ready_to_complete: z.boolean(),
    nominees_to_call: z.array(
      z.object({
        related_party_id: uuidSchema,
        full_name: z.string(),
        contact: z.string().nullable(),
      }),
    ),
    withdrawal: z.object(cancellationShape).nullable(),
    dropped_cancellations: z.array(
      z.object({
        ...cancellationShape,
        outcome: z.string(),
        decided_by: uuidSchema,
        decided_at: instantSchema,
        rejection_reason: z.string().nullable(),
      }),
    ),
    /** Everyone who had a hand in an open exit (MG-27); not on a platform that doesn't say yet. */
    maker_ids: z.array(uuidSchema).default([]),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((exit) => ({
    id: exit.id,
    memberId: exit.member_id,
    kind: exit.kind,
    status: exit.status,
    noticeGivenOn: exit.notice_given_on,
    /** When the notice ends. */
    effectiveOn: exit.effective_on,
    /** `null` once closed, or where the society has no business date. */
    daysRemaining: exit.days_remaining,
    /** The last day the law gives the society to pay the member's deposits back. */
    refundDueOn: exit.refund_due_on,
    previousStatus: exit.previous_status,
    deathRecordDocumentId: exit.death_record_document_id,
    signedFormDocumentId: exit.signed_form_document_id,
    resolutionReference: exit.resolution_reference,
    missingEvidence: exit.missing_evidence,
    clearance: exit.clearance,
    readyToComplete: exit.ready_to_complete,
    /** Of a completed death: whom no message can reach. */
    nomineesToCall: exit.nominees_to_call.map((nominee) => ({
      relatedPartyId: nominee.related_party_id,
      fullName: nominee.full_name,
      contact: nominee.contact,
    })),
    /** The cancellation that waits, or the one that ended the exit. */
    withdrawal: exit.withdrawal && {
      requestedBy: exit.withdrawal.requested_by,
      requestedAt: exit.withdrawal.requested_at,
      reason: exit.withdrawal.reason,
    },
    droppedCancellations: exit.dropped_cancellations.map((dropped) => ({
      outcome: dropped.outcome,
      requestedBy: dropped.requested_by,
      requestedAt: dropped.requested_at,
      reason: dropped.reason,
      decidedBy: dropped.decided_by,
      decidedAt: dropped.decided_at,
      rejectionReason: dropped.rejection_reason,
    })),
    makerIds: exit.maker_ids,
    requestedBy: exit.requested_by,
    requestedAt: exit.requested_at,
    decidedBy: exit.decided_by,
    decidedAt: exit.decided_at,
    rowVersion: exit.row_version,
  }));

export type MemberExit = z.output<typeof exitSchema>;

export const exitPageSchema = pageSchema(exitSchema);

/** An exit in the society's list, without anybody's words. */
const queuedExitSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    member_number: z.string().nullable(),
    display_name: z.string(),
    member_status: z.string(),
    kind: z.string(),
    status: z.string(),
    effective_on: businessDateSchema,
    days_remaining: z.number().int().nullable(),
    withdrawal_pending: z.boolean(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    row_version: z.number().int(),
  })
  .transform((exit) => ({
    id: exit.id,
    memberId: exit.member_id,
    memberNumber: exit.member_number,
    displayName: exit.display_name,
    kind: exit.kind,
    status: exit.status,
    effectiveOn: exit.effective_on,
    daysRemaining: exit.days_remaining,
    withdrawalPending: exit.withdrawal_pending,
    requestedBy: exit.requested_by,
    requestedAt: exit.requested_at,
  }));

export type QueuedExit = z.output<typeof queuedExitSchema>;

export const queuedExitPageSchema = pageSchema(queuedExitSchema);
