import { z } from 'zod';
import { trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The loans that ran when the society moved in: the detail behind an opening batch's lines on the
 * loan accounts (`/api/v1/loan-openings/{batch}`, platform #618). Money is a decimal string, never a
 * number.
 */

const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const amountSchema = z.string().regex(/^\d+(\.\d+)?$/);
const countSchema = z.number().int().min(0);

export const loanOpeningLineSchema = z
  .object({
    member_id: uuidSchema,
    loan_product_id: uuidSchema,
    product_code: z.string(),
    branch_id: uuidSchema,
    old_loan_number: z.string(),
    paid_out_on: businessDateSchema,
    currency_code: currencySchema,
    original_principal: amountSchema,
    principal: amountSchema,
    accrued_interest: amountSchema,
    fees: amountSchema,
    penalties: amountSchema,
    principal_overdue: amountSchema,
    interest_overdue: amountSchema,
    overdue_since: businessDateSchema.nullable(),
    annual_rate: z.string(),
    instalments_left: countSchema,
    next_due_on: businessDateSchema.nullable(),
    times_restructured: countSchema,
    pledged_amount: amountSchema,
    loan_id: uuidSchema.nullable(),
  })
  .transform((line) => {
    const money = (amount: string) => trimToMinorUnit(amount, line.currency_code);
    return {
      memberId: line.member_id,
      productId: line.loan_product_id,
      productCode: line.product_code,
      branchId: line.branch_id,
      oldLoanNumber: line.old_loan_number,
      paidOutOn: line.paid_out_on,
      currencyCode: line.currency_code,
      originalPrincipal: money(line.original_principal),
      principal: money(line.principal),
      accruedInterest: money(line.accrued_interest),
      fees: money(line.fees),
      penalties: money(line.penalties),
      principalOverdue: money(line.principal_overdue),
      interestOverdue: money(line.interest_overdue),
      overdueSince: line.overdue_since,
      annualRate: line.annual_rate,
      instalmentsLeft: line.instalments_left,
      nextDueOn: line.next_due_on,
      timesRestructured: line.times_restructured,
      pledgedAmount: money(line.pledged_amount),
      /** The loan, once the batch was approved. */
      loanId: line.loan_id,
    };
  });
export type LoanOpeningLine = z.output<typeof loanOpeningLineSchema>;
export const loanOpeningPageSchema = pageSchema(loanOpeningLineSchema);

const totalSchema = z
  .object({
    branch_id: uuidSchema,
    currency_code: currencySchema,
    loans: countSchema,
    principal: amountSchema,
    accrued_interest: amountSchema,
    fees_and_penalties: amountSchema,
  })
  .transform((total) => ({
    branchId: total.branch_id,
    currencyCode: total.currency_code,
    loans: total.loans,
    principal: trimToMinorUnit(total.principal, total.currency_code),
    accruedInterest: trimToMinorUnit(total.accrued_interest, total.currency_code),
    feesAndPenalties: trimToMinorUnit(total.fees_and_penalties, total.currency_code),
  }));
export type LoanOpeningTotal = z.output<typeof totalSchema>;

export const loanOpeningTotalsSchema = z
  .object({ totals: z.array(totalSchema) })
  .transform(({ totals }) => totals);

/** What a file holds. `loaded` is false after a check, and when any row is at fault. */
export const loanImportSchema = z
  .object({
    loaded: z.boolean(),
    row_count: countSchema,
    problem_count: countSchema,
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
export type LoanImport = z.output<typeof loanImportSchema>;
