import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';

/** What a member is, or was, charged to join (`MemberAdmissionFeeResponse`). */
export const admissionFeeSchema = z
  .object({
    /** `NONE`, `DUE`, `POSTED` or `UNKNOWN`. */
    state: z.string(),
    amount: z.string().nullable(),
    currency_code: z.string().nullable(),
    bylaw_version_number: z.number().int().nullable(),
    payment_reference_recorded: z.boolean(),
    /** The codes an admission would be refused with, as far as the register can tell. */
    problems: z.array(z.string()),
    warnings: z.array(z.string()),
    other_members_with_reference: z.number().int(),
    journal: z.object({ id: uuidSchema, reference: z.string() }).nullable(),
  })
  .transform((fee) => ({
    state: fee.state,
    amount: fee.amount,
    currencyCode: fee.currency_code,
    bylawVersionNumber: fee.bylaw_version_number,
    paymentReferenceRecorded: fee.payment_reference_recorded,
    problems: fee.problems,
    warnings: fee.warnings,
    otherMembersWithReference: fee.other_members_with_reference,
    journal: fee.journal,
  }));

export type AdmissionFee = z.output<typeof admissionFeeSchema>;
