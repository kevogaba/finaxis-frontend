import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { INTEREST_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import type { DepositFamily } from '../families';
import { PRODUCT_TYPES, type ProductType } from '../products/deposit-product-contract';

/**
 * Members' deposit and savings accounts, what moved them and their statements (platform #588 and #594,
 * ADR 0068). The two families have their own routes and shapes, read here into one. A row carries the
 * member's id and never their name (DG-5). Money is a decimal string in the account's currency.
 */

export const ACCOUNT_STATUSES = ['OPEN', 'FROZEN', 'DORMANT', 'CLOSED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export type InterestRoute = (typeof INTEREST_ROUTES)[number];

export const MOVEMENT_TYPES = [
  'CREDIT',
  'WITHDRAWAL',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'INTEREST',
  'CHARGE',
  'OFFSET',
  'REFUND',
  'UNCLAIMED',
  'OPENING',
  'REVERSAL',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

const shared = {
  id: uuidSchema,
  account_number: z.string(),
  member_id: uuidSchema,
  product_name: z.string(),
  branch_id: uuidSchema,
  status: z.enum(ACCOUNT_STATUSES),
  currency_code: z.string(),
  balance: z.string(),
  available_balance: z.string(),
  opened_on: businessDateSchema,
  closed_on: businessDateSchema.nullable(),
  row_version: z.number().int(),
};

const common = (account: z.output<z.ZodObject<typeof shared>>) => ({
  id: account.id,
  accountNumber: account.account_number,
  memberId: account.member_id,
  productName: account.product_name,
  branchId: account.branch_id,
  status: account.status,
  currencyCode: account.currency_code,
  balance: account.balance,
  /** What is left after pledges and legal holds, never below zero. */
  availableBalance: account.available_balance,
  openedOn: account.opened_on,
  closedOn: account.closed_on,
  rowVersion: account.row_version,
});

/** What only a savings account has. */
export interface SavingsFacts {
  /** What the member calls it, to tell two accounts apart. */
  name: string | null;
  target: { amount: string; on: string } | null;
  lastMemberActivityOn: string | null;
  dormantSince: string | null;
  /** A fixed or call deposit is running: nothing goes in or out until it ends. */
  termRunning: boolean;
}

export type DepositAccount = ReturnType<typeof common> & {
  productId: string;
  productType: ProductType;
  /** Where the yearly interest goes; `null` follows the by-laws, and savings have none. */
  interestRoute: InterestRoute | null;
  /** `null` for member deposits. */
  savings: SavingsFacts | null;
};

const bosaAccountSchema = z
  .object({
    ...shared,
    bosa_product_id: uuidSchema,
    interest_route: z.enum(INTEREST_ROUTES).nullable(),
  })
  .transform((account): DepositAccount => ({
    ...common(account),
    productId: account.bosa_product_id,
    productType: 'MEMBER_DEPOSIT',
    interestRoute: account.interest_route,
    savings: null,
  }));

const savingsAccountSchema = z
  .object({
    ...shared,
    savings_product_id: uuidSchema,
    product_type: z.enum(PRODUCT_TYPES),
    name: z.string().nullable(),
    target: z.object({ amount: z.string(), target_on: businessDateSchema }).nullable(),
    last_member_activity_on: businessDateSchema.nullable(),
    dormant_since: businessDateSchema.nullable(),
    term_running: z.boolean(),
  })
  .transform((account): DepositAccount => ({
    ...common(account),
    productId: account.savings_product_id,
    productType: account.product_type,
    interestRoute: null,
    savings: {
      name: account.name,
      target: account.target && { amount: account.target.amount, on: account.target.target_on },
      lastMemberActivityOn: account.last_member_activity_on,
      dormantSince: account.dormant_since,
      termRunning: account.term_running,
    },
  }));

export const accountPageSchema = {
  savings: pageSchema(savingsAccountSchema),
  bosa: pageSchema(bosaAccountSchema),
};

/** One account by itself, the only read that names the child a savings account is for. */
export interface DepositAccountRecord {
  account: DepositAccount;
  child: { name: string; bornOn: string } | null;
}

export const accountRecordSchema: Record<DepositFamily, z.ZodType<DepositAccountRecord>> = {
  savings: z
    .object({
      account: savingsAccountSchema,
      child: z.object({ name: z.string(), born_on: businessDateSchema }).nullable(),
    })
    .transform(({ account, child }) => ({
      account,
      child: child && { name: child.name, bornOn: child.born_on },
    })),
  bosa: bosaAccountSchema.transform((account) => ({ account, child: null })),
};

export const movementPageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      movement_type: z.enum(MOVEMENT_TYPES),
      amount: z.string(),
      currency_code: z.string(),
      value_date: businessDateSchema,
      source_reference: z.string(),
      reversed_by_movement_id: uuidSchema.nullable(),
      created_at: instantSchema,
    })
    .transform((movement) => ({
      id: movement.id,
      type: movement.movement_type,
      /** Signed: negative when it left the account. */
      amount: movement.amount,
      currencyCode: movement.currency_code,
      valueDate: movement.value_date,
      sourceReference: movement.source_reference,
      reversedByMovementId: movement.reversed_by_movement_id,
    })),
);
export type DepositMovement = z.output<typeof movementPageSchema>['items'][number];

export const statementSchema = z
  .object({
    account_number: z.string(),
    currency_code: z.string(),
    from: businessDateSchema,
    to: businessDateSchema,
    opening_balance: z.string(),
    closing_balance: z.string(),
    held_amount: z.string(),
    accrued_interest: z.string(),
    items: z.array(
      z
        .object({
          deposit_movement_id: uuidSchema,
          movement_type: z.enum(MOVEMENT_TYPES),
          value_date: businessDateSchema,
          amount: z.string(),
          balance: z.string(),
        })
        .transform((line) => ({
          movementId: line.deposit_movement_id,
          type: line.movement_type,
          valueDate: line.value_date,
          amount: line.amount,
          balance: line.balance,
        })),
    ),
    next_cursor: z.string().nullable(),
  })
  .transform((statement) => ({
    accountNumber: statement.account_number,
    currencyCode: statement.currency_code,
    from: statement.from,
    to: statement.to,
    /** Before and after this page, not the window. */
    openingBalance: statement.opening_balance,
    closingBalance: statement.closing_balance,
    /** What pledges and legal orders keep in the account now, whatever the window. */
    heldAmount: statement.held_amount,
    /** Earned up to now and not yet added. Always zero for member deposits. */
    accruedInterest: statement.accrued_interest,
    lines: statement.items,
    nextCursor: statement.next_cursor,
  }));
export type DepositStatement = z.output<typeof statementSchema>;

const statedAccountSchema = z
  .object({
    deposit_account_id: uuidSchema,
    account_number: z.string(),
    product_name: z.string(),
    branch_id: uuidSchema,
    status: z.enum(ACCOUNT_STATUSES),
    currency_code: z.string(),
    closing_balance: z.string(),
    held_amount: z.string(),
    accrued_interest: z.string(),
  })
  .transform((account) => ({
    id: account.deposit_account_id,
    accountNumber: account.account_number,
    productName: account.product_name,
    branchId: account.branch_id,
    status: account.status,
    currencyCode: account.currency_code,
    balance: account.closing_balance,
    heldAmount: account.held_amount,
    accruedInterest: account.accrued_interest,
  }));
export type StatedAccount = z.output<typeof statedAccountSchema>;

/** All that a member holds. A family the reader may not see is `null`, not empty. */
export const memberStatementSchema = z.object({
  bosa: pageSchema(statedAccountSchema).nullable(),
  savings: pageSchema(statedAccountSchema).nullable(),
});

/** What a member agreed to pay into their deposits each month. For one month the last stated counts. */
export const monthlyAmountPageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      monthly_amount: z.string(),
      currency_code: z.string(),
      effective_from: businessDateSchema,
      created_at: instantSchema,
      created_by: uuidSchema.nullable(),
    })
    .transform((plan) => ({
      id: plan.id,
      amount: plan.monthly_amount,
      currencyCode: plan.currency_code,
      /** The first day of a month. */
      from: plan.effective_from,
      createdAt: plan.created_at,
      createdBy: plan.created_by,
    })),
);
export type MonthlyAmount = z.output<typeof monthlyAmountPageSchema>['items'][number];
