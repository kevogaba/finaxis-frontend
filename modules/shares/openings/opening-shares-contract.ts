import { z } from 'zod';
import { trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * What each member had paid for shares when the society moved in: the detail behind an opening
 * balance batch's `SHARE_CAPITAL` line (`/api/v1/share-openings/{batch}`, platform #557 and #563).
 * Money is a decimal string in the product's currency, never a number.
 */

const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const amountSchema = z.string().regex(/^\d+(\.\d+)?$/);

export const openingShareLineSchema = z
  .object({
    share_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    share_product_id: uuidSchema,
    product_code: z.string(),
    branch_id: uuidSchema,
    amount: amountSchema,
    currency_code: currencySchema,
    first_paid_on: businessDateSchema.nullable(),
  })
  .transform((line) => ({
    accountId: line.share_account_id,
    accountNumber: line.account_number,
    memberId: line.member_id,
    productId: line.share_product_id,
    productCode: line.product_code,
    branchId: line.branch_id,
    amount: trimToMinorUnit(line.amount, line.currency_code),
    currencyCode: line.currency_code,
    firstPaidOn: line.first_paid_on,
  }));
export type OpeningShareLine = z.output<typeof openingShareLineSchema>;

export const openingShareLinePageSchema = pageSchema(openingShareLineSchema);

const totalSchema = z
  .object({
    branch_id: uuidSchema,
    currency_code: currencySchema,
    amount: amountSchema,
    accounts: z.number().int().min(0),
  })
  .transform((total) => ({
    branchId: total.branch_id,
    currencyCode: total.currency_code,
    amount: trimToMinorUnit(total.amount, total.currency_code),
    accounts: total.accounts,
  }));
export type OpeningShareTotal = z.output<typeof totalSchema>;

export const openingShareTotalsSchema = z
  .object({ totals: z.array(totalSchema) })
  .transform(({ totals }) => totals);

/** What a file holds. `loaded` is false after a check, and when any row is at fault. */
export const openingShareImportSchema = z
  .object({
    loaded: z.boolean(),
    row_count: z.number().int().min(0),
    problem_count: z.number().int().min(0),
    problems: z.array(z.object({ row: z.number().int().min(1), code: z.string() })),
    over_cap_count: z.number().int().min(0),
    over_cap_rows: z.array(z.number().int().min(1)),
    cap_checked: z.boolean(),
    totals: z.array(totalSchema),
  })
  .transform((report) => ({
    loaded: report.loaded,
    rowCount: report.row_count,
    problemCount: report.problem_count,
    problems: report.problems,
    overCapCount: report.over_cap_count,
    overCapRows: report.over_cap_rows,
    capChecked: report.cap_checked,
    totals: report.totals,
  }));
export type OpeningShareImport = z.output<typeof openingShareImportSchema>;
