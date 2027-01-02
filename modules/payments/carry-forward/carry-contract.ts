import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { refuse } from '@/lib/refuse';

export const CARRIED_KINDS = ['STATEMENT', 'UNIDENTIFIED', 'DIFFERENCE'] as const;
export type CarriedKind = (typeof CARRIED_KINDS)[number];

/** What a day may end without: an account's statement, unidentified money or a difference. */
export interface CarriedSubject {
  kind: CarriedKind;
  /** The account, the item or the difference. */
  id: string;
}

/** Why something stayed open when one business day ended (platform #582, `DayEndCarryForward`). */
export const carriedSchema = z
  .object({
    id: uuidSchema,
    business_date: businessDateSchema,
    settlement_account_id: uuidSchema.nullable(),
    suspense_item_id: uuidSchema.nullable(),
    reconciliation_exception_id: uuidSchema.nullable(),
    reason: z.string().nullable(),
    created_by: uuidSchema,
    created_at: instantSchema,
  })
  .transform((value, context) => {
    const subject: CarriedSubject | null =
      value.settlement_account_id !== null
        ? { kind: 'STATEMENT', id: value.settlement_account_id }
        : value.suspense_item_id !== null
          ? { kind: 'UNIDENTIFIED', id: value.suspense_item_id }
          : value.reconciliation_exception_id !== null
            ? { kind: 'DIFFERENCE', id: value.reconciliation_exception_id }
            : null;
    if (subject === null) {
      return refuse(context, { message: 'Something was carried forward.' });
    }
    return {
      id: value.id,
      date: value.business_date,
      subject,
      reason: value.reason,
      createdBy: value.created_by,
      createdAt: value.created_at,
    };
  });

export type Carried = z.output<typeof carriedSchema>;
export const carriedPageSchema = pageSchema(carriedSchema);
