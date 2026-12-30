import { z } from 'zod';
import { isPositiveAmount, trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * What members' deposits and savings held when the society moved in: the detail behind an opening
 * batch's control account lines (`/api/v1/deposits/{bosa,savings}-openings/{batch}`, platform #591
 * and #601). Money is a decimal string, never a number.
 */

const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const amountSchema = z.string().regex(/^\d+(\.\d+)?$/);

/** What a fixed deposit brought in does when it ends; the platform takes no other instruction. */
export const ROLL_INSTRUCTIONS = ['ROLL_PRINCIPAL', 'ROLL_ALL'] as const;

const termSchema = z
  .object({
    rate_percent: z.string(),
    placed_on: businessDateSchema,
    matures_on: businessDateSchema.nullable(),
    instruction: z.string().nullable(),
  })
  .transform((term) => ({
    ratePercent: term.rate_percent,
    placedOn: term.placed_on,
    maturesOn: term.matures_on,
    instruction: term.instruction,
  }));

const common = {
  member_id: uuidSchema,
  product_code: z.string(),
  branch_id: uuidSchema,
  amount: amountSchema,
  currency_code: currencySchema,
  account_number: z.string().nullable(),
};
const read = (line: {
  member_id: string;
  product_code: string;
  branch_id: string;
  amount: string;
  currency_code: string;
  account_number: string | null;
}) => ({
  memberId: line.member_id,
  productCode: line.product_code,
  branchId: line.branch_id,
  amount: trimToMinorUnit(line.amount, line.currency_code),
  currencyCode: line.currency_code,
  /** The account, once the batch was approved. */
  accountNumber: line.account_number,
});

export const bosaOpeningLineSchema = z
  .object({
    ...common,
    bosa_product_id: uuidSchema,
    monthly_amount: amountSchema.nullable(),
    bosa_account_id: uuidSchema.nullable(),
  })
  .transform((line) => ({
    ...read(line),
    productId: line.bosa_product_id,
    accountId: line.bosa_account_id,
    monthlyAmount:
      line.monthly_amount === null
        ? null
        : trimToMinorUnit(line.monthly_amount, line.currency_code),
    oldAccountNumber: null,
    lastActivityOn: null,
    accruedInterest: null,
    term: null,
  }));

export const savingsOpeningLineSchema = z
  .object({
    ...common,
    savings_product_id: uuidSchema,
    old_account_number: z.string(),
    last_activity_on: businessDateSchema.nullable(),
    accrued_interest: amountSchema.nullable(),
    term: termSchema.nullable(),
    savings_account_id: uuidSchema.nullable(),
  })
  .transform((line) => ({
    ...read(line),
    productId: line.savings_product_id,
    accountId: line.savings_account_id,
    monthlyAmount: null,
    oldAccountNumber: line.old_account_number,
    lastActivityOn: line.last_activity_on,
    accruedInterest:
      line.accrued_interest === null
        ? null
        : trimToMinorUnit(line.accrued_interest, line.currency_code),
    term: line.term,
  }));

/** A line of either family; what only the other family has is `null`. */
export interface DepositOpeningLine {
  memberId: string;
  productId: string;
  productCode: string;
  branchId: string;
  amount: string;
  currencyCode: string;
  accountId: string | null;
  accountNumber: string | null;
  monthlyAmount: string | null;
  oldAccountNumber: string | null;
  lastActivityOn: string | null;
  accruedInterest: string | null;
  term: z.output<typeof termSchema> | null;
}

export const bosaOpeningPageSchema = pageSchema(bosaOpeningLineSchema);
export const savingsOpeningPageSchema = pageSchema(savingsOpeningLineSchema);

const totalSchema = z
  .object({
    branch_id: uuidSchema,
    currency_code: currencySchema,
    amount: amountSchema,
    accounts: z.number().int().min(0),
    accrued_interest: amountSchema,
  })
  .transform((total) => ({
    branchId: total.branch_id,
    currencyCode: total.currency_code,
    amount: trimToMinorUnit(total.amount, total.currency_code),
    accounts: total.accounts,
    accruedInterest: trimToMinorUnit(total.accrued_interest, total.currency_code),
  }));
export type DepositOpeningTotal = z.output<typeof totalSchema>;

/** The interest the accounts are owed, as totals of their own. Branches that owe none are left out:
 * the platform compares the batch's interest line only where there is some. */
export const interestTotals = (totals: readonly DepositOpeningTotal[]) =>
  totals
    .filter((total) => isPositiveAmount(total.accruedInterest))
    .map((total) => ({ ...total, amount: total.accruedInterest }));

export const depositOpeningTotalsSchema = z
  .object({ totals: z.array(totalSchema) })
  .transform(({ totals }) => totals);

/** What a file holds. `loaded` is false after a check, and when any row is at fault. */
export const depositImportSchema = z
  .object({
    loaded: z.boolean(),
    row_count: z.number().int().min(0),
    problem_count: z.number().int().min(0),
    problems: z.array(z.object({ row: z.number().int().min(1), code: z.string() })),
    file_totals: z.array(totalSchema),
  })
  .transform((report) => ({
    loaded: report.loaded,
    rowCount: report.row_count,
    problemCount: report.problem_count,
    problems: report.problems,
    fileTotals: report.file_totals,
  }));
export type DepositImport = z.output<typeof depositImportSchema>;
