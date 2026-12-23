import { z } from 'zod';
import {
  businessDateSchema,
  instantSchema,
  pageSchema,
  uuidSchema,
  type PageMetadata,
} from '@/lib/api/wire';

/**
 * Wire shapes for the period-end FX revaluation (`FxRevaluationController`, completion contract).
 * Amounts and rates are decimal strings; debit is positive.
 */

const signedSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

const lineSchema = z
  .object({
    account_id: uuidSchema,
    /** Set by the preview only: a run's lines always answer null. */
    account_code: z.string().nullable(),
    /** Null is the institution level: the total less the branches, never every branch. */
    branch_id: uuidSchema.nullable(),
    currency_code: z.string(),
    foreign_balance: signedSchema,
    functional_balance: signedSchema,
    /** These three are null together, in a preview whose currency has no closing rate. */
    closing_rate: signedSchema.nullable(),
    target_functional: signedSchema.nullable(),
    adjustment_functional: signedSchema.nullable(),
    journal_entry_id: uuidSchema.nullable(),
  })
  .transform((line) => ({
    accountId: line.account_id,
    accountCode: line.account_code,
    branchId: line.branch_id,
    currencyCode: line.currency_code,
    foreignBalance: line.foreign_balance,
    functionalBalance: line.functional_balance,
    closingRate: line.closing_rate,
    targetFunctional: line.target_functional,
    adjustmentFunctional: line.adjustment_functional,
    journalEntryId: line.journal_entry_id,
  }));

export type RevaluationLine = z.output<typeof lineSchema>;

/** Every position on the period's last day, in one unpaged answer. Writes nothing. */
export const revaluationPreviewSchema = z
  .object({
    fiscal_period_id: uuidSchema,
    revaluation_date: businessDateSchema,
    functional_currency_code: z.string(),
    applicable: z.boolean(),
    missing_rate_currencies: z.array(z.string()),
    lines_considered: z.number().int().nonnegative(),
    lines_adjusted: z.number().int().nonnegative(),
    lines: z.array(lineSchema),
  })
  .transform((preview) => ({
    fiscalPeriodId: preview.fiscal_period_id,
    revaluationDate: preview.revaluation_date,
    functionalCurrencyCode: preview.functional_currency_code,
    applicable: preview.applicable,
    missingRateCurrencies: preview.missing_rate_currencies,
    linesConsidered: preview.lines_considered,
    linesAdjusted: preview.lines_adjusted,
    lines: preview.lines,
  }));

export type RevaluationPreview = z.output<typeof revaluationPreviewSchema>;

export const revaluationRunSchema = z
  .object({
    id: uuidSchema,
    fiscal_period_id: uuidSchema,
    run_number: z.number().int().positive(),
    revaluation_date: businessDateSchema,
    functional_currency_code: z.string(),
    lines_considered: z.number().int().nonnegative(),
    lines_adjusted: z.number().int().nonnegative(),
    journals_posted: z.number().int().nonnegative(),
    created_at: instantSchema,
    created_by: uuidSchema,
  })
  .transform((run) => ({
    id: run.id,
    fiscalPeriodId: run.fiscal_period_id,
    runNumber: run.run_number,
    revaluationDate: run.revaluation_date,
    functionalCurrencyCode: run.functional_currency_code,
    linesConsidered: run.lines_considered,
    linesAdjusted: run.lines_adjusted,
    journalsPosted: run.journals_posted,
    createdAt: run.created_at,
    createdBy: run.created_by,
  }));

export type RevaluationRun = z.output<typeof revaluationRunSchema>;

/** An offset page (`ApiPage`), newest run first. */
export const revaluationRunPageSchema = pageSchema(revaluationRunSchema);

/** One run with a page of its lines. The paging is flat, not `ApiPage`; it becomes one here. */
export const revaluationRunDetailSchema = z
  .object({
    run: revaluationRunSchema,
    lines: z.array(lineSchema),
    page: z.number().int().nonnegative(),
    page_size: z.number().int().nonnegative(),
    total_lines: z.number().int().nonnegative(),
  })
  .transform((detail) => {
    const totalPages =
      detail.page_size === 0 ? 0 : Math.ceil(detail.total_lines / detail.page_size);
    return {
      run: detail.run,
      lines: detail.lines,
      page: {
        number: detail.page,
        size: detail.page_size,
        totalItems: detail.total_lines,
        totalPages,
        hasNext: detail.page + 1 < totalPages,
        hasPrevious: detail.page > 0,
      } satisfies PageMetadata,
    };
  });

/** What the run's own answer is read for: the record to open. Its lines are unpaged. */
export const createdRunSchema = z.object({ run: z.object({ id: uuidSchema }) });
