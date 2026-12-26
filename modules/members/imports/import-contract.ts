import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** One file of members from an older system (platform #549), and what its trial run counted. The
 * status and the failure stay plain strings, as the record's enums do. */
const importSchema = z
  .object({
    id: uuidSchema,
    status: z.string(),
    row_count: z.number().int(),
    member_count: z.number().int(),
    error_count: z.number().int(),
    warning_count: z.number().int(),
    flagged_count: z.number().int(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    applied_at: instantSchema.nullable(),
    failure_code: z.string().nullable(),
    row_version: z.number().int(),
  })
  .transform((batch) => ({
    id: batch.id,
    status: batch.status,
    /** Lines that state something. */
    rowCount: batch.row_count,
    memberCount: batch.member_count,
    errorCount: batch.error_count,
    warningCount: batch.warning_count,
    /** Members with a warning, who need a KYC review once they are in. */
    flaggedCount: batch.flagged_count,
    proposedBy: batch.proposed_by,
    proposedAt: batch.proposed_at,
    decidedBy: batch.decided_by,
    decidedAt: batch.decided_at,
    decisionReason: batch.decision_reason,
    appliedAt: batch.applied_at,
    rowVersion: batch.row_version,
  }));

export type MemberImport = z.output<typeof importSchema>;

export const importPageSchema = pageSchema(importSchema);

export const importDetailSchema = z
  .object({
    batch: importSchema,
    highest_legacy_number: z.number().int().nullable(),
    next_member_number: z.number().int(),
  })
  .transform((detail) => ({
    ...detail.batch,
    highestLegacyNumber: detail.highest_legacy_number,
    nextMemberNumber: detail.next_member_number,
  }));

export type MemberImportDetail = z.output<typeof importDetailSchema>;
