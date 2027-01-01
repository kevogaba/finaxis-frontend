import { z } from 'zod';
import { pageSchema, uuidSchema } from '@/lib/api/wire';
import { decisionSchema } from '../lending-decision';

/** Parts of a loan that somebody asked not to collect (platform #614, `LoanWaiverController`). */

export const WAIVER_KINDS = ['PENALTY_WAIVER', 'INTEREST_WAIVER', 'FEE_WAIVER'] as const;
export type WaiverKind = (typeof WAIVER_KINDS)[number];

export const waiverSchema = z
  .object({
    id: uuidSchema,
    loan_id: uuidSchema,
    loan_number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    kind: z.enum(WAIVER_KINDS),
    amount: z.string(),
    currency_code: z.string(),
    reason: z.string(),
    decision: decisionSchema,
  })
  .transform((waiver) => ({
    id: waiver.id,
    loanId: waiver.loan_id,
    loanNumber: waiver.loan_number,
    memberId: waiver.member_id,
    branchId: waiver.branch_id,
    kind: waiver.kind,
    amount: waiver.amount,
    currencyCode: waiver.currency_code,
    reason: waiver.reason,
    ...waiver.decision,
  }));
export type Waiver = z.output<typeof waiverSchema>;
export const waiverPageSchema = pageSchema(waiverSchema);
