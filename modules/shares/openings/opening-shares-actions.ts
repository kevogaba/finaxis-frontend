'use server';

import { randomUUID } from 'node:crypto';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { openingShareImportSchema, type OpeningShareImport } from './opening-shares-contract';
import { SHARES_CSV_MAX_LENGTH, sharesProblemMessage } from './opening-shares-csv';
import { openingSharesPath } from './opening-shares-rules';
import { amendSharesFields, memberSharesCsv, memberSharesSchema } from './opening-shares-schemas';

const path = (batchId: string) => `/api/v1/share-openings/${batchId}`;

const EXPLAINED: readonly Explained[] = [
  [
    'accounting.opening_batch_not_the_maker',
    "Only the person who created this draft can change the members' shares.",
  ],
  [
    'accounting.opening_batch_not_editable',
    "These opening balances are no longer a draft, so they can't be changed. Reload the page.",
  ],
  [
    'accounting.opening_batch_not_found',
    'These opening balances no longer exist. Go back to the opening balances list.',
  ],
  ['accounting.posting_retries_exhausted', "The ledger was busy. Try again; it's safe to retry."],
  [
    'shares.member_not_eligible',
    'Only an admitted member who is not leaving can have shares here. Reload the page.',
  ],
  [
    'shares.amount_invalid',
    'Check the amount and try again.',
    { amount: 'Use no more decimals than the currency allows.' },
  ],
  [
    'shares.opening_first_payment_invalid',
    'The first payment is after the opening date.',
    { firstPaidOn: 'Choose the opening date or an earlier day.' },
  ],
  [
    'shares.account_closed',
    "This member's share account is closed, so nothing can be added to it.",
  ],
  ['request_body_too_large', 'This file is too large. Split it into several files.'],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Reload the page to see it.',
  ],
];

/** Reads the file for the batch. A check writes nothing, so each one sends a key of its own, or the
 * platform would replay the earlier answer after a member has been admitted meanwhile. */
const send = async (batchId: string, csv: string, checkOnly: boolean, key: string) =>
  openingShareImportSchema.parse(
    await apiPost(`${path(batchId)}/import`, { csv, check_only: checkOnly }, key),
  );

/** What was loaded shows on the batch's Members' shares tab. */
function open(batchId: string): never {
  refresh();
  redirect(openingSharesPath(batchId));
}

const FIELD_OF: Readonly<Record<string, string>> = {
  member_unknown: 'memberNumber',
  product_unknown: 'productCode',
  amount_invalid: 'amount',
  first_paid_after_opening: 'firstPaidOn',
};

const memberInput = z
  .object({ idempotencyKey: z.uuid(), batchId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    idempotencyKey: input.idempotencyKey,
    batchId: input.batchId,
    values: formValues(memberSharesSchema)(input, context),
  }));

/**
 * One member, found by their number. The platform's own route for a member takes their id, which
 * someone who prepares the books may not be able to look up, so this is a file of one row. It is
 * checked first: a refused file is an answer the platform keeps under its key, so the form's own key
 * is only spent on a load that can succeed.
 */
export async function stateMemberShares(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const refused: string[] = [];
  const result = await runServerAction(memberInput, formData, async (input) => {
    const csv = memberSharesCsv(input.values);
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
  const message = sharesProblemMessage(code);
  const field = FIELD_OF[code];
  return {
    ok: false,
    formError: field === undefined ? message : 'Check the highlighted fields and try again.',
    fieldErrors: field === undefined ? {} : { [field]: message },
    code: 'validation_failed',
    requestId: null,
  };
}

const lineInput = {
  idempotencyKey: z.uuid(),
  batchId: uuidSchema,
  memberId: uuidSchema,
  productId: uuidSchema,
};
const amendInput = z.object({ ...lineInput, ...amendSharesFields });
const removeInput = z.object(lineInput);

/** PUT: this member's line is replaced and everybody else's stays. */
const putLine = (
  input: z.output<typeof removeInput>,
  line: { amount: string; first_paid_on?: string },
) =>
  apiPut(
    `${path(input.batchId)}/lines`,
    { lines: [{ member_id: input.memberId, share_product_id: input.productId, ...line }] },
    input.idempotencyKey,
  );

export async function amendMemberShares(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(amendInput, formData, (input) =>
      putLine(input, {
        amount: input.amount,
        ...(input.firstPaidOn === '' ? {} : { first_paid_on: toWireDate(input.firstPaidOn) }),
      }),
    ),
    EXPLAINED,
  );
}

/** An amount of zero is what takes a member out. */
export async function removeMemberShares(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(removeInput, formData, (input) => putLine(input, { amount: '0' })),
    EXPLAINED,
  );
}

const importInput = z.object({
  idempotencyKey: z.uuid(),
  batchId: uuidSchema,
  checkOnly: z.enum(['true', 'false']).transform((value) => value === 'true'),
  // As JSON, because a form field's own line breaks are rewritten on the way.
  csv: z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: 'custom', message: 'Choose the file again.' });
        return z.NEVER;
      }
    })
    .pipe(z.string().min(1).max(SHARES_CSV_MAX_LENGTH)),
});

export type SharesImportResult = ActionResult & { report?: OpeningShareImport };

/** Checks the file, or loads it and opens the members' shares. A file at fault is an answer, not a
 * failure: its report lists the rows. */
export async function importMemberShares(
  _previous: SharesImportResult | null,
  formData: FormData,
): Promise<SharesImportResult> {
  const reports: OpeningShareImport[] = [];
  const result = await runServerAction(importInput, formData, async (input) => {
    const key = input.checkOnly ? randomUUID() : input.idempotencyKey;
    const report = await send(input.batchId, input.csv, input.checkOnly, key);
    if (report.loaded) open(input.batchId);
    reports.push(report);
  });
  return result.ok ? { ...result, report: reports[0] } : explainAll(result, EXPLAINED);
}
