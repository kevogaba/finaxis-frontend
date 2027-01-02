import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { refuse } from '@/lib/refuse';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** Money between a vault, a bank account and a float (`/api/v1/treasury-transfers`, platform #576, ADR
 * 0067 M10), called movements here so that they aren't taken for cash between tills. */

export const MOVEMENT_STATUSES = [
  ...(['PENDING', 'APPROVED', 'SENT', 'RECEIVED'] as const),
  ...(['REJECTED', 'WITHDRAWN', 'CANCELLED'] as const),
] as const;
export type MovementStatus = (typeof MOVEMENT_STATUSES)[number];

/** Where money leaves or arrives. */
export interface MovementEnd {
  kind: 'VAULT' | 'ACCOUNT';
  id: string;
}

const endOf = (tillId: string | null, accountId: string | null): MovementEnd | null => {
  if (tillId !== null) return { kind: 'VAULT', id: tillId };
  return accountId === null ? null : { kind: 'ACCOUNT', id: accountId };
};

export const movementSchema = z
  .object({
    id: uuidSchema,
    from_till_id: uuidSchema.nullable(),
    from_settlement_account_id: uuidSchema.nullable(),
    to_till_id: uuidSchema.nullable(),
    to_settlement_account_id: uuidSchema.nullable(),
    amount: decimalSchema,
    currency_code: z.string(),
    expected_on: businessDateSchema,
    status: z.enum(MOVEMENT_STATUSES),
    request_reason: z.string().nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    external_reference: z.string().nullable(),
    sent_journal_entry_id: uuidSchema.nullable(),
    received_by: uuidSchema.nullable(),
    received_at: instantSchema.nullable(),
    received_journal_entry_id: uuidSchema.nullable(),
    cancelled_by: uuidSchema.nullable(),
    cancelled_at: instantSchema.nullable(),
    cancel_reason: z.string().nullable(),
  })
  .transform((movement, context) => {
    const from = endOf(movement.from_till_id, movement.from_settlement_account_id);
    const to = endOf(movement.to_till_id, movement.to_settlement_account_id);
    if (from === null || to === null) {
      return refuse(context, { message: 'A movement has two ends.' });
    }
    return {
      id: movement.id,
      from,
      to,
      amount: movement.amount,
      currencyCode: movement.currency_code,
      expectedOn: movement.expected_on,
      status: movement.status,
      requestReason: movement.request_reason,
      requestedBy: movement.requested_by,
      requestedAt: movement.requested_at,
      decidedBy: movement.decided_by,
      decidedAt: movement.decided_at,
      decisionReason: movement.decision_reason,
      selfApproved: movement.self_approved,
      /** What the bank knows it by. */
      reference: movement.external_reference,
      sentJournalId: movement.sent_journal_entry_id,
      receivedBy: movement.received_by,
      receivedAt: movement.received_at,
      receivedJournalId: movement.received_journal_entry_id,
      cancelledBy: movement.cancelled_by,
      cancelledAt: movement.cancelled_at,
      cancelReason: movement.cancel_reason,
    };
  });

export type Movement = z.output<typeof movementSchema>;
export const movementPageSchema = pageSchema(movementSchema);
