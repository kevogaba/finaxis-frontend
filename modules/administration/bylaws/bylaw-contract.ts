import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The institution's by-laws (`GET /api/v1/tenant/bylaws`, platform #534, ADR 0062 D6). Each version
 * states all four values. The fee is a decimal string in the functional currency, never a number;
 * dates are `dd-MM-yyyy`; instants are ISO-8601 with their offset.
 */

export const BYLAW_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'SUPERSEDED',
] as const;
export const MEMBER_TYPES = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'] as const;

export type BylawStatus = (typeof BYLAW_STATUSES)[number];
export type MemberType = (typeof MEMBER_TYPES)[number];

const parametersSchema = z
  .object({
    entrance_fee: z.object({
      amount: z.string().regex(/^\d+(\.\d+)?$/),
      currency: z.string().regex(/^[A-Z]{3}$/),
    }),
    exit_notice_days: z.number().int(),
    dormancy_months: z.number().int(),
    allowed_member_types: z.array(z.enum(MEMBER_TYPES)).min(1),
  })
  .transform((values) => ({
    entranceFee: values.entrance_fee,
    exitNoticeDays: values.exit_notice_days,
    dormancyMonths: values.dormancy_months,
    allowedMemberTypes: values.allowed_member_types,
  }));

export type BylawParameters = z.output<typeof parametersSchema>;

export const bylawVersionSchema = z
  .object({
    id: uuidSchema,
    version_number: z.number().int(),
    status: z.enum(BYLAW_STATUSES),
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
    parameters: parametersSchema,
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    row_version: z.number().int(),
  })
  .transform((version) => ({
    id: version.id,
    versionNumber: version.version_number,
    status: version.status,
    effectiveFrom: version.effective_from,
    effectiveTo: version.effective_to,
    parameters: version.parameters,
    proposedBy: version.proposed_by,
    proposedAt: version.proposed_at,
    decidedBy: version.decided_by,
    decidedAt: version.decided_at,
    decisionReason: version.decision_reason,
    rowVersion: version.row_version,
  }));

export type BylawVersion = z.output<typeof bylawVersionSchema>;

export const bylawPageSchema = pageSchema(bylawVersionSchema);
