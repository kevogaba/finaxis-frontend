import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { quotedChargeSchema } from '../products/loan-product-contract';

/**
 * Running and finished loans, what happened to them and their statements (platform #609 to #616,
 * ADR 0069). A row carries the member's id and never their name (LG-4). Money is a decimal string in
 * the loan's currency; interest has up to six decimals, because it is earned by the day.
 */

export const LOAN_STATUSES = ['ACTIVE', 'CLOSED', 'CANCELLED'] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const MOVEMENT_TYPES = [
  'DISBURSEMENT',
  'CHARGE',
  'REPAYMENT',
  'FEE',
  'PENALTY',
  'WAIVER',
  'ARREARS_CAPITALISED',
  'OPENING',
  'REVERSAL',
] as const;
export type LoanMovementType = (typeof MOVEMENT_TYPES)[number];

export const REPAYMENT_SOURCES = ['RECEIPT', 'DEPOSITS', 'SHARES', 'NEW_LOAN'] as const;
export type RepaymentSource = (typeof REPAYMENT_SOURCES)[number];

export const PAYOUT_CHANNELS = ['SAVINGS', 'BANK', 'MOBILE_MONEY', 'CHEQUE'] as const;
export type LoanPayoutChannel = (typeof PAYOUT_CHANNELS)[number];

export const LOAN_KINDS = ['NEW', 'TOP_UP', 'REFINANCE', 'RESCHEDULE', 'RESTRUCTURE'] as const;
export type LoanKind = (typeof LOAN_KINDS)[number];

export const DEDUCTION_KINDS = ['SHORT', 'EXCESS', 'STOPPED', 'LEFT_EMPLOYMENT'] as const;
export type DeductionKind = (typeof DEDUCTION_KINDS)[number];

/** The parts of a debt. */
const partsSchema = z.object({
  principal: z.string(),
  interest: z.string(),
  fees: z.string(),
  penalty: z.string(),
  total: z.string(),
});
export type LoanParts = z.output<typeof partsSchema>;

export const loanSchema = z
  .object({
    id: uuidSchema,
    loan_number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    loan_application_id: uuidSchema.nullable(),
    loan_product_id: uuidSchema,
    loan_product_name: z.string(),
    loan_product_version_id: uuidSchema,
    currency_code: z.string(),
    annual_rate_percent: z.string(),
    approved_principal: z.string(),
    schedule_version: z.number().int(),
    replaces_loan_id: uuidSchema.nullable(),
    status: z.enum(LOAN_STATUSES),
    disbursed_on: businessDateSchema,
    matures_on: businessDateSchema,
    closed_on: businessDateSchema.nullable(),
    owed: partsSchema,
    principal_due: z.string(),
    interest_due: z.string(),
    past_due_since: businessDateSchema.nullable(),
    days_past_due: z.number().int(),
    payments: z
      .object({
        instalments_paid: z.number().int(),
        instalments: z.number().int(),
        next_due_on: businessDateSchema.nullable(),
        next_due_amount: z.string().nullable(),
      })
      .nullable(),
  })
  .transform((loan) => ({
    id: loan.id,
    loanNumber: loan.loan_number,
    memberId: loan.member_id,
    branchId: loan.branch_id,
    /** `null` for a loan the institution brought in with its opening balances. */
    applicationId: loan.loan_application_id,
    productId: loan.loan_product_id,
    productName: loan.loan_product_name,
    productVersionId: loan.loan_product_version_id,
    currencyCode: loan.currency_code,
    annualRate: loan.annual_rate_percent,
    lent: loan.approved_principal,
    /** The plan of payments in use; each change or early repayment starts another. */
    plan: loan.schedule_version,
    /** The loan that this one cleared. */
    replacesLoanId: loan.replaces_loan_id,
    status: loan.status,
    paidOutOn: loan.disbursed_on,
    endsOn: loan.matures_on,
    closedOn: loan.closed_on,
    /** Everything owed, due or not. */
    owed: loan.owed,
    principalDue: loan.principal_due,
    interestDue: loan.interest_due,
    lateSince: loan.past_due_since,
    daysLate: loan.days_past_due,
    /** How far its payments are; `null` once it doesn't run. */
    payments: loan.payments && {
      paid: loan.payments.instalments_paid,
      of: loan.payments.instalments,
      /** Today or later. What is late is not in it. */
      next:
        loan.payments.next_due_on === null || loan.payments.next_due_amount === null
          ? null
          : { on: loan.payments.next_due_on, amount: loan.payments.next_due_amount },
    },
  }));
export type Loan = z.output<typeof loanSchema>;
export const loanPageSchema = pageSchema(loanSchema);

export const instalmentPageSchema = pageSchema(
  z
    .object({
      number: z.number().int(),
      due_on: businessDateSchema,
      principal_due: z.string(),
      interest_due: z.string(),
      fees_due: z.string(),
      total_due: z.string(),
    })
    .transform((line) => ({
      number: line.number,
      dueOn: line.due_on,
      principal: line.principal_due,
      interest: line.interest_due,
      fees: line.fees_due,
      total: line.total_due,
    })),
);
export type LoanInstalment = z.output<typeof instalmentPageSchema>['items'][number];

export const loanMovementPageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      movement_type: z.enum(MOVEMENT_TYPES),
      parts: partsSchema,
      value_date: businessDateSchema,
      paid_from: z.enum(REPAYMENT_SOURCES).nullable(),
      reverses_movement_id: uuidSchema.nullable(),
    })
    .transform((movement) => ({
      id: movement.id,
      type: movement.movement_type,
      /** Signed: negative when it took off the debt. */
      parts: movement.parts,
      valueDate: movement.value_date,
      paidFrom: movement.paid_from,
      reversesId: movement.reverses_movement_id,
    })),
);
export type LoanMovement = z.output<typeof loanMovementPageSchema>['items'][number];

export const loanPayoutPageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      tranche_number: z.number().int(),
      gross_amount: z.string(),
      charges_amount: z.string(),
      cleared_amount: z.string(),
      net_amount: z.string(),
      channel: z.enum(PAYOUT_CHANNELS).nullable(),
      deposit_account_id: uuidSchema.nullable(),
      payout_id: uuidSchema.nullable(),
      authorised_by: uuidSchema,
      status: z.enum(['PAID', 'RETURNED']),
      returned_on: businessDateSchema.nullable(),
      created_at: instantSchema,
    })
    .transform((payout) => ({
      id: payout.id,
      part: payout.tranche_number,
      amount: payout.gross_amount,
      keptBack: payout.charges_amount,
      /** What of it paid an earlier loan off. */
      cleared: payout.cleared_amount,
      received: payout.net_amount,
      channel: payout.channel,
      savingsAccountId: payout.deposit_account_id,
      payoutId: payout.payout_id,
      paidBy: payout.authorised_by,
      cameBack: payout.status === 'RETURNED',
      returnedOn: payout.returned_on,
      paidAt: payout.created_at,
    })),
);
export type LoanPayout = z.output<typeof loanPayoutPageSchema>['items'][number];

export const loanChangePageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      kind: z.enum(LOAN_KINDS),
      from_schedule_version: z.number().int(),
      to_schedule_version: z.number().int(),
      days_past_due_before: z.number().int(),
      capitalised_movement_id: uuidSchema.nullable(),
      applied_on: businessDateSchema,
      applied_by: uuidSchema,
    })
    .transform((change) => ({
      id: change.id,
      kind: change.kind,
      fromPlan: change.from_schedule_version,
      toPlan: change.to_schedule_version,
      daysLateBefore: change.days_past_due_before,
      /** What was overdue became part of the loan. */
      addedOverdue: change.capitalised_movement_id !== null,
      appliedOn: change.applied_on,
      appliedBy: change.applied_by,
    })),
);
export type LoanChange = z.output<typeof loanChangePageSchema>['items'][number];

/** Months in which an employer paid something else than it was asked for the member in all. */
export const deductionPageSchema = pageSchema(
  z
    .object({
      period: businessDateSchema,
      employer_id: uuidSchema,
      kind: z.enum(DEDUCTION_KINDS),
      expected: z.string(),
      credited: z.string(),
      currency_code: z.string(),
    })
    .transform(({ employer_id: employerId, currency_code: currencyCode, ...deduction }) => ({
      ...deduction,
      employerId,
      currencyCode,
    })),
);
export type LoanDeduction = z.output<typeof deductionPageSchema>['items'][number];

export const clearanceSchema = z
  .object({
    on: businessDateSchema,
    currency_code: z.string(),
    owed: partsSchema,
    charges: z.array(quotedChargeSchema),
    total: z.string(),
  })
  .transform(({ currency_code: currencyCode, ...clearance }) => ({ ...clearance, currencyCode }));
export type LoanClearance = z.output<typeof clearanceSchema>;

export const loanStatementSchema = z
  .object({
    currency_code: z.string(),
    from: businessDateSchema,
    to: businessDateSchema,
    opening_balance: z.string(),
    closing_balance: z.string(),
    items: z.array(
      z
        .object({
          loan_movement_id: uuidSchema,
          movement_type: z.enum(MOVEMENT_TYPES),
          value_date: businessDateSchema,
          amount: z.string(),
          balance: z.string(),
        })
        .transform((line) => ({
          movementId: line.loan_movement_id,
          type: line.movement_type,
          valueDate: line.value_date,
          /** Signed: negative when it was paid. */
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
export type LoanStatement = z.output<typeof loanStatementSchema>;

const comingSchema = z
  .object({
    instalments: z.number().int(),
    next_due_on: businessDateSchema.nullable(),
    next_instalment: z.string().nullable(),
    ends_on: businessDateSchema.nullable(),
  })
  .transform((coming) => ({
    payments: coming.instalments,
    nextAmount: coming.next_instalment,
    endsOn: coming.ends_on,
  }));

/** What a repayment would do to a loan today. Nothing is stored. */
export const repaymentOutlookSchema = z
  .object({
    currency_code: z.string(),
    charges: z.array(quotedChargeSchema),
    clears: z.boolean(),
    changes_schedule: z.boolean(),
    before: comingSchema,
    after: comingSchema,
  })
  .transform((outlook) => ({
    currencyCode: outlook.currency_code,
    charges: outlook.charges,
    clears: outlook.clears,
    /** Whether the payments still to come get another plan. */
    changesPlan: outlook.changes_schedule,
    before: outlook.before,
    after: outlook.after,
  }));
export type RepaymentOutlook = z.output<typeof repaymentOutlookSchema>;
