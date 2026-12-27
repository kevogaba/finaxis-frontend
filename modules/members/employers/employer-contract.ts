import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The institution's employers (`/api/v1/tenant/employers`, platform pull request 775). A proposal is
 * part of the employer it is about, and one waits at a time: `proposed_*` hold it, and `decided_by`
 * is null while it does.
 */

export const EMPLOYER_STATUSES = [
  'ACTIVE',
  'INACTIVE',
  'PENDING_APPROVAL',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type EmployerStatus = (typeof EMPLOYER_STATUSES)[number];

export const employerSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    check_off_code: z.string().nullable(),
    status: z.enum(EMPLOYER_STATUSES),
    proposed_name: z.string().nullable(),
    proposed_check_off_code: z.string().nullable(),
    proposed_status: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    proposed_by: uuidSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    proposal_withdrawn: z.boolean(),
    row_version: z.number().int(),
  })
  .transform((employer) => ({
    id: employer.id,
    code: employer.code,
    name: employer.name,
    checkOffCode: employer.check_off_code,
    status: employer.status,
    /** Set while a change waits, also when only the check-off code changes. */
    proposedName: employer.proposed_name,
    /** With `proposedName` set, null leaves the employer without a check-off code. */
    proposedCheckOffCode: employer.proposed_check_off_code,
    proposedStatus: employer.proposed_status,
    /** Who made the latest proposal, decided or not. */
    proposedBy: employer.proposed_by,
    decidedBy: employer.decided_by,
    decidedAt: employer.decided_at,
    decisionReason: employer.decision_reason,
    proposalWithdrawn: employer.proposal_withdrawn,
    rowVersion: employer.row_version,
  }));

export type Employer = z.output<typeof employerSchema>;

export const employerPageSchema = pageSchema(employerSchema);

/** An active employer, as a choice. */
export const employerOptionPageSchema = pageSchema(
  z.object({ id: uuidSchema, code: z.string(), name: z.string() }),
);
