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
import { loanImportSchema, type LoanImport } from './loan-opening-contract';
import { loanProblemMessage } from './loan-opening-csv';
import { openingLoansPath } from './loan-opening-rules';
import {
  loanCsv,
  loanDetailsSchema,
  loanLineBody,
  loanOpeningSchema,
  UNKNOWN_TERMS,
} from './loan-opening-schemas';
import { openingsApi } from './loan-opening-service';

/** The refusals of a line that is there already, each in the words of a file's row. */
const LINE_CODES = [
  'terms_missing',
  'number_taken',
  'amount_invalid',
  'date_invalid',
  'instalments_invalid',
  'loan_terms_invalid',
  'member_not_eligible',
].map((code) => `lending.opening_${code}`);
const EXPLAINED: readonly Explained[] = [
  ...detailRefusals('these loans'),
  ...LINE_CODES.map((code): Explained => [code, loanProblemMessage(code)]),
];

/** Reads the file for the batch. A check writes nothing, so each one sends a key of its own, or the
 * platform would replay the earlier answer after a member has been admitted meanwhile. */
const send = async (batchId: string, csv: string, checkOnly: boolean, key: string) =>
  loanImportSchema.parse(
    await apiPost(`${openingsApi(batchId)}/import`, { csv, check_only: checkOnly }, key),
  );

/** What was stored shows on the Loans tab. */
function open(batchId: string, at: { page?: number; size?: number } = {}) {
  refresh();
  redirect(
    hrefWith(openingLoansPath(batchId), new URLSearchParams(), {
      page: at.page ? String(at.page) : null,
      size: at.size ? String(at.size) : null,
    }),
  );
}

const FIELD_OF: Readonly<Record<string, string>> = {
  member_unknown: 'memberNumber',
  'lending.opening_member_not_eligible': 'memberNumber',
  product_unknown: 'productCode',
  'lending.opening_product_unknown': 'productCode',
  'lending.opening_terms_missing': 'productCode',
  old_number_invalid: 'oldLoanNumber',
  'lending.opening_number_invalid': 'oldLoanNumber',
  'lending.opening_number_taken': 'oldLoanNumber',
  'lending.opening_instalments_invalid': 'instalmentsLeft',
};

const addInput = z
  .object({ idempotencyKey: z.uuid(), batchId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    idempotencyKey: input.idempotencyKey,
    batchId: input.batchId,
    values: formValues(loanOpeningSchema(UNKNOWN_TERMS))(input, context),
  }));

/**
 * One loan, its borrower found by number. The platform's own route takes a member's id, which
 * someone who prepares the books may not be able to look up, so this is a file of one row. It is
 * checked first: a refused file is an answer the platform keeps under its key, so the form's own key
 * is only spent on a load that can succeed.
 */
export async function addOpeningLoan(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const refused: string[] = [];
  const result = await runServerAction(addInput, formData, async (input) => {
    const csv = loanCsv(input.values);
    const checked = await send(input.batchId, csv, true, randomUUID());
    const report =
      checked.problemCount > 0
        ? checked
        : await send(input.batchId, csv, false, input.idempotencyKey);
    if (report.loaded) open(input.batchId);
    refused.push(report.problems[0]?.code ?? '');
  });
  const code = refused[0];
  if (code === undefined) return explainAll(result, EXPLAINED);
  const message = loanProblemMessage(code);
  const field = FIELD_OF[code];
  return {
    ok: false,
    formError: field === undefined ? message : 'Check the highlighted fields and try again.',
    fieldErrors: field === undefined ? {} : { [field]: message },
    code: 'validation_failed',
    requestId: null,
  };
}

const lineShape = {
  idempotencyKey: z.uuid(),
  batchId: uuidSchema,
  memberId: uuidSchema,
  productId: uuidSchema,
  oldLoanNumber: z.string().min(1).max(60),
};
type Line = z.output<z.ZodObject<typeof lineShape>>;

/** PUT: this loan's line is replaced and every other stays. */
const putLine = (input: Line, line: ReturnType<typeof loanLineBody>) =>
  apiPut(
    `${openingsApi(input.batchId)}/lines`,
    {
      lines: [
        {
          member_id: input.memberId,
          loan_product_id: input.productId,
          old_loan_number: input.oldLoanNumber,
          ...line,
        },
      ],
    },
    input.idempotencyKey,
  );

const amendInput = z
  .object({
    ...lineShape,
    page: z.coerce.number().int().min(0),
    size: z.coerce.number().int().min(1),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(loanDetailsSchema(UNKNOWN_TERMS))(input, context),
  }));

/** Goes back to the page of the list it came from. */
export async function amendOpeningLoan(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(amendInput, formData, async (input) => {
      await putLine(input, loanLineBody(input.values));
      open(input.batchId, { page: input.page, size: input.size });
    }),
    EXPLAINED,
  );
}

const removeInput = z.object({ ...lineShape, paidOutOn: z.iso.date() });

/** Nothing owed is what takes a loan out; the platform then reads only the line's name. */
export async function removeOpeningLoan(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(removeInput, formData, (input) =>
      putLine(
        input,
        loanLineBody({
          paidOutOn: input.paidOutOn,
          originalPrincipal: '0',
          principal: '0',
          accruedInterest: '',
          fees: '',
          penalties: '',
          principalOverdue: '',
          interestOverdue: '',
          overdueSince: '',
          annualRate: '0',
          instalmentsLeft: '0',
          nextDueOn: '',
          timesRestructured: '',
          pledgedAmount: '',
        }),
      ),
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

/** Checks the file, or loads it and opens the Loans tab. A file at fault is an answer, not a
 * failure: its report lists the rows. */
export async function importOpeningLoans(
  _previous: DetailImportResult<LoanImport> | null,
  formData: FormData,
): Promise<DetailImportResult<LoanImport>> {
  const reports: LoanImport[] = [];
  const result = await runServerAction(importInput, formData, async (input) => {
    const key = input.checkOnly ? randomUUID() : input.idempotencyKey;
    const report = await send(input.batchId, input.csv, input.checkOnly, key);
    if (report.loaded) open(input.batchId);
    reports.push(report);
  });
  return result.ok ? { ...result, report: reports[0] } : explainAll(result, EXPLAINED);
}
