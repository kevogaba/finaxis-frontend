import { z } from 'zod';
import { pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Who signs for a joint, group or corporate member, and for whom a person signs (platform #776).
 * Every enum stays a plain string, as the record's do.
 */
const signatorySchema = z
  .object({
    member_id: uuidSchema,
    role: z.string(),
    status: z.string(),
    /** An active or dormant member: nobody else can act for another. */
    counts_towards_mandate: z.boolean(),
    /** Both `null` when the reader may not view the signatory's own branch. */
    member_number: z.string().nullable(),
    display_name: z.string().nullable(),
  })
  .transform((signatory) => ({
    memberId: signatory.member_id,
    role: signatory.role,
    status: signatory.status,
    counts: signatory.counts_towards_mandate,
    memberNumber: signatory.member_number,
    displayName: signatory.display_name,
  }));

export type Signatory = z.output<typeof signatorySchema>;

export const memberSignatoriesSchema = z
  .object({
    member_id: uuidSchema,
    row_version: z.number().int(),
    mandate_rule: z.string().nullable(),
    required_signatories: z.number().int().nullable(),
    counted_signatories: z.number().int(),
    mandate_satisfied: z.boolean(),
    signatories: z.array(signatorySchema),
  })
  .transform((set) => ({
    rowVersion: set.row_version,
    mandateRule: set.mandate_rule,
    required: set.required_signatories,
    counted: set.counted_signatories,
    satisfied: set.mandate_satisfied,
    signatories: set.signatories,
  }));

export type MemberSignatories = z.output<typeof memberSignatoriesSchema>;

const mandateSchema = z
  .object({
    member_id: uuidSchema,
    member_type: z.string(),
    status: z.string(),
    member_number: z.string().nullable(),
    display_name: z.string(),
    mandate_rule: z.string().nullable(),
    role: z.string(),
  })
  .transform((mandate) => ({
    memberId: mandate.member_id,
    memberType: mandate.member_type,
    status: mandate.status,
    memberNumber: mandate.member_number,
    displayName: mandate.display_name,
    mandateRule: mandate.mandate_rule,
    role: mandate.role,
  }));

export type Mandate = z.output<typeof mandateSchema>;

export const mandatePageSchema = pageSchema(mandateSchema);
