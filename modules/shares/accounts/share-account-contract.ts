import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { PAYOUT_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { SHARE_CLASSES } from '../products/share-product-contract';

/**
 * Members' share accounts (`/api/v1/share-accounts`), what moved them and their statement (platform
 * #554 and #439, ADR 0064 D1). A row carries the member's id and never their name (SG-1). Money is a
 * decimal string in the account's currency, never a number.
 */

export const SHARE_ACCOUNT_STATUSES = ['OPEN', 'CLOSED'] as const;
export type ShareAccountStatus = (typeof SHARE_ACCOUNT_STATUSES)[number];

export const MOVEMENT_TYPES = [
  'CONTRIBUTION',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'REFUND',
  'OFFSET',
  'SEIZURE',
  'REINVESTMENT',
  'OPENING',
  'REVERSAL',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const shareAccountSchema = z
  .object({
    id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    share_product_id: uuidSchema,
    product_code: z.string(),
    product_name: z.string(),
    share_class: z.enum(SHARE_CLASSES),
    branch_id: uuidSchema,
    status: z.enum(SHARE_ACCOUNT_STATUSES),
    opened_on: businessDateSchema,
    closed_on: businessDateSchema.nullable(),
    currency_code: z.string(),
    paid_amount: z.string(),
    full_shares: z.number().int().nullable(),
    last_movement_on: businessDateSchema.nullable(),
    dividend_payout_route: z.enum(PAYOUT_ROUTES).nullable(),
  })
  .transform((account) => ({
    id: account.id,
    accountNumber: account.account_number,
    memberId: account.member_id,
    productId: account.share_product_id,
    productCode: account.product_code,
    productName: account.product_name,
    shareClass: account.share_class,
    branchId: account.branch_id,
    status: account.status,
    openedOn: account.opened_on,
    closedOn: account.closed_on,
    currencyCode: account.currency_code,
    paidAmount: account.paid_amount,
    /** `null` while no terms of the product are in force, so nothing says what a share costs. */
    fullShares: account.full_shares,
    lastMovementOn: account.last_movement_on,
    /** `null` follows the by-laws. */
    payoutRoute: account.dividend_payout_route,
  }));

export type ShareAccount = z.output<typeof shareAccountSchema>;

export const shareAccountPageSchema = pageSchema(shareAccountSchema);

export const shareMovementSchema = z
  .object({
    id: uuidSchema,
    share_account_id: uuidSchema,
    movement_type: z.enum(MOVEMENT_TYPES),
    amount: z.string(),
    currency_code: z.string(),
    value_date: businessDateSchema,
    source_reference: z.string(),
    journal_entry_id: uuidSchema,
    reverses_movement_id: uuidSchema.nullable(),
    reversed_by_movement_id: uuidSchema.nullable(),
    reason: z.string().nullable(),
    created_at: instantSchema,
    created_by: uuidSchema.nullable(),
  })
  .transform((movement) => ({
    id: movement.id,
    accountId: movement.share_account_id,
    type: movement.movement_type,
    /** Signed: negative when shares leave. */
    amount: movement.amount,
    currencyCode: movement.currency_code,
    valueDate: movement.value_date,
    sourceReference: movement.source_reference,
    reversedByMovementId: movement.reversed_by_movement_id,
    reason: movement.reason,
    createdBy: movement.created_by,
  }));

export type ShareMovement = z.output<typeof shareMovementSchema>;

export const shareMovementPageSchema = pageSchema(shareMovementSchema);

export const shareStatementSchema = z
  .object({
    currency_code: z.string(),
    from: businessDateSchema,
    to: businessDateSchema,
    opening_balance: z.string(),
    closing_balance: z.string(),
    items: z.array(
      z
        .object({
          share_movement_id: uuidSchema,
          movement_type: z.enum(MOVEMENT_TYPES),
          value_date: businessDateSchema,
          amount: z.string(),
          balance: z.string(),
        })
        .transform((line) => ({
          movementId: line.share_movement_id,
          type: line.movement_type,
          valueDate: line.value_date,
          amount: line.amount,
          balance: line.balance,
        })),
    ),
    next_cursor: z.string().nullable(),
  })
  .transform((statement) => ({
    currencyCode: statement.currency_code,
    from: statement.from,
    to: statement.to,
    /** Before and after this page, not the window. */
    openingBalance: statement.opening_balance,
    closingBalance: statement.closing_balance,
    lines: statement.items,
    nextCursor: statement.next_cursor,
  }));

export type ShareStatement = z.output<typeof shareStatementSchema>;
