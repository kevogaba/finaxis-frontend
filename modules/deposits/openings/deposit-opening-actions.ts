'use server';

import { randomUUID } from 'node:crypto';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { hrefWith } from '@/lib/api/query-string';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { DetailImportResult } from '@/modules/accounting/opening-balances/components/detail-import-form';
import { detailCsvField } from '@/modules/accounting/opening-balances/opening-detail-csv';
import { detailRefusals } from '@/modules/accounting/opening-balances/opening-detail-failures';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { FAMILIES, familyInfo, type DepositFamily } from '../families';
import { depositImportSchema, type DepositImport } from './deposit-opening-contract';
import { depositProblemMessage } from './deposit-opening-csv';
import { openingDepositsPath } from './deposit-opening-rules';
import {
  bosaAmountFields,
  bosaCsv,
  bosaOpeningSchema,
  savingsCsv,
  savingsDetailsSchema,
  savingsLineBody,
  savingsOpeningSchema,
  UNKNOWN_TERMS,
} from './deposit-opening-schemas';

const path = (family: DepositFamily, batchId: string) =>
  `${familyInfo(family).openingsApi}/${batchId}`;

const DECIMALS = 'Use no more decimals than the currency allows.';
const EXPLAINED: readonly Explained[] = [
  ...detailRefusals('these accounts'),
  [
    'deposits.member_not_eligible',
    'Only an admitted member who is not leaving can be listed here. Reload the page.',
  ],
  ['deposits.amount_invalid', 'Check the amounts and try again.', { amount: DECIMALS }],
  [
    'deposits.opening_last_use_invalid',
    'The last use is after the opening date.',
    { lastActivityOn: 'Choose the opening date or an earlier day.' },
  ],
  ['deposits.opening_term_invalid', depositProblemMessage('deposits.opening_term_invalid')],
  ['deposits.opening_line_invalid', "This product can't have one of these details."],
  ['deposits.account_closed', "The member's account of this product is closed."],
];

/** Reads the file for the batch. A check writes nothing, so each one sends a key of its own, or the
 * platform would replay the earlier answer after a member has been admitted meanwhile. */
const send = async (
  family: DepositFamily,
  batchId: string,
  csv: string,
  checkOnly: boolean,
  key: string,
) =>
  depositImportSchema.parse(
    await apiPost(`${path(family, batchId)}/import`, { csv, check_only: checkOnly }, key),
  );

/** What was stored shows on the family's tab. */
function open(family: DepositFamily, batchId: string, at: { page?: number; size?: number } = {}) {
  refresh();
  const tab = openingDepositsPath(family, batchId);
  redirect(
    hrefWith(tab, new URLSearchParams(), {
      page: at.page ? String(at.page) : null,
      size: at.size ? String(at.size) : null,
    }),
  );
}

const FIELD_OF: Readonly<Record<string, string>> = {
  member_unknown: 'memberNumber',
  'deposits.member_not_eligible': 'memberNumber',
  product_unknown: 'productCode',
  amount_invalid: 'amount',
  'deposits.amount_invalid': 'amount',
  old_number_invalid: 'oldAccountNumber',
  'deposits.opening_last_use_invalid': 'lastActivityOn',
  rate_invalid: 'ratePercent',
};

const rowInput = <S extends z.ZodType>(schema: S) =>
  z
    .object({ idempotencyKey: z.uuid(), batchId: uuidSchema, values: z.string() })
    .transform((input, context) => ({
      idempotencyKey: input.idempotencyKey,
      batchId: input.batchId,
      values: formValues(schema)(input, context),
    }));

/**
 * One account, its member found by number. The platform's own route takes a member's id, which
 * someone who prepares the books may not be able to look up, so this is a file of one row. It is
 * checked first: a refused file is an answer the platform keeps under its key, so the form's own key
 * is only spent on a load that can succeed.
 */
async function addOne<S extends z.ZodType>(
  family: DepositFamily,
  schema: S,
  csvOf: (values: z.output<S>) => string,
  formData: FormData,
): Promise<ActionResult> {
  const refused: string[] = [];
  const result = await runServerAction(rowInput(schema), formData, async (input) => {
    const csv = csvOf(input.values);
    const checked = await send(family, input.batchId, csv, true, randomUUID());
    const report =
      checked.problemCount > 0
        ? checked
        : await send(family, input.batchId, csv, false, input.idempotencyKey);
    if (report.loaded) open(family, input.batchId);
    refused.push(report.problems[0]?.code ?? '');
  });
  const code = refused[0];
  if (code === undefined) return explainAll(result, EXPLAINED);
  const message = depositProblemMessage(code);
  const field = FIELD_OF[code];
  return {
    ok: false,
    formError: field === undefined ? message : 'Check the highlighted fields and try again.',
    fieldErrors: field === undefined ? {} : { [field]: message },
    code: 'validation_failed',
    requestId: null,
  };
}

export async function addMemberDeposit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return await addOne('bosa', bosaOpeningSchema(UNKNOWN_TERMS), bosaCsv, formData);
}

export async function addSavingsAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return await addOne('savings', savingsOpeningSchema(UNKNOWN_TERMS), savingsCsv, formData);
}

const lineShape = {
  idempotencyKey: z.uuid(),
  batchId: uuidSchema,
  memberId: uuidSchema,
  productId: uuidSchema,
};

/** PUT: this account's line is replaced and every other stays. */
const putLine = (
  family: DepositFamily,
  input: { idempotencyKey: string; batchId: string; memberId: string; productId: string },
  line: Readonly<Record<string, unknown>>,
) =>
  apiPut(
    `${path(family, input.batchId)}/lines`,
    {
      lines: [
        { member_id: input.memberId, [familyInfo(family).productIdKey]: input.productId, ...line },
      ],
    },
    input.idempotencyKey,
  );

const amendBosaInput = z.object({ ...lineShape, ...bosaAmountFields });

export async function amendMemberDeposit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(amendBosaInput, formData, (input) =>
      putLine('bosa', input, {
        amount: input.amount,
        monthly_amount: input.monthlyAmount || null,
      }),
    ),
    EXPLAINED,
  );
}

const oldAccountNumber = z.string().min(1).max(60);
const amendSavingsInput = z
  .object({
    ...lineShape,
    oldAccountNumber,
    page: z.coerce.number().int().min(0),
    size: z.coerce.number().int().min(1),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(savingsDetailsSchema(UNKNOWN_TERMS))(input, context),
  }));

/** A savings line has too much to change for a dialog, so it has a page, and goes back to the page
 * of the list it came from. */
export async function amendSavingsAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(amendSavingsInput, formData, async (input) => {
      await putLine('savings', input, {
        old_account_number: input.oldAccountNumber,
        ...savingsLineBody(input.values),
      });
      open('savings', input.batchId, { page: input.page, size: input.size });
    }),
    EXPLAINED,
  );
}

const removeInput = z.object({
  ...lineShape,
  family: z.enum(FAMILIES),
  oldAccountNumber: oldAccountNumber.optional(),
});

/** An amount of zero is what takes an account out. */
export async function removeOpeningAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(removeInput, formData, (input) =>
      putLine(input.family, input, {
        amount: '0',
        ...(input.family === 'savings' ? { old_account_number: input.oldAccountNumber } : {}),
      }),
    ),
    EXPLAINED,
  );
}

const importInput = z.object({
  idempotencyKey: z.uuid(),
  batchId: uuidSchema,
  checkOnly: z.enum(['true', 'false']).transform((value) => value === 'true'),
  csv: detailCsvField,
});

/** Checks the file, or loads it and opens the family's tab. A file at fault is an answer, not a
 * failure: its report lists the rows. */
async function importFile(
  family: DepositFamily,
  formData: FormData,
): Promise<DetailImportResult<DepositImport>> {
  const reports: DepositImport[] = [];
  const result = await runServerAction(importInput, formData, async (input) => {
    const key = input.checkOnly ? randomUUID() : input.idempotencyKey;
    const report = await send(family, input.batchId, input.csv, input.checkOnly, key);
    if (report.loaded) open(family, input.batchId);
    reports.push(report);
  });
  return result.ok ? { ...result, report: reports[0] } : explainAll(result, EXPLAINED);
}

export async function importMemberDeposits(
  _previous: DetailImportResult<DepositImport> | null,
  formData: FormData,
): Promise<DetailImportResult<DepositImport>> {
  return await importFile('bosa', formData);
}

export async function importSavings(
  _previous: DetailImportResult<DepositImport> | null,
  formData: FormData,
): Promise<DetailImportResult<DepositImport>> {
  return await importFile('savings', formData);
}
