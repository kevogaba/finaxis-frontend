import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Members behind with their compulsory shares (`GET /api/v1/share-buildup-arrears`, platform #560),
 * worked out when it is read and stored nowhere, and what each nominee of a member who died receives
 * (`GET /share-accounts/{id}/nominee-parts`, #561). Money is a decimal string, never a number.
 */
const shareArrearsSchema = z
  .object({
    member_id: uuidSchema,
    member_number: z.string(),
    branch_id: uuidSchema,
    /** `INITIAL`, the part due from admission, or `FULL`, the whole minimum. */
    milestone: z.string(),
    due_on: businessDateSchema,
    currency_code: z.string(),
    required: z.string(),
    paid: z.string(),
    shortfall: z.string(),
  })
  .transform((row) => ({
    memberId: row.member_id,
    memberNumber: row.member_number,
    branchId: row.branch_id,
    milestone: row.milestone,
    dueOn: row.due_on,
    currencyCode: row.currency_code,
    required: row.required,
    paid: row.paid,
    shortfall: row.shortfall,
  }));

export type ShareArrears = z.output<typeof shareArrearsSchema>;

/** A page may hold fewer rows than asked for, or none, and still have a next one. */
export const shareArrearsPageSchema = keysetPageSchema(shareArrearsSchema);

export const nomineeDivisionSchema = z
  .object({
    currency_code: z.string(),
    total_amount: z.string(),
    transferred_amount: z.string(),
    remaining_amount: z.string(),
    undivided_amount: z.string(),
    nominees: z.array(
      z
        .object({ related_party_id: uuidSchema, percent: z.string(), amount: z.string() })
        .transform((part) => ({
          partyId: part.related_party_id,
          percent: part.percent,
          amount: part.amount,
        })),
    ),
  })
  .transform((division) => ({
    currencyCode: division.currency_code,
    total: division.total_amount,
    transferred: division.transferred_amount,
    remaining: division.remaining_amount,
    /** What no nominee is named for. */
    undivided: division.undivided_amount,
    parts: division.nominees,
  }));

export type NomineeDivision = z.output<typeof nomineeDivisionSchema>;
