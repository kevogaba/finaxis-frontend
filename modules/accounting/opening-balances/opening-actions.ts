'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPatch, apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { RowProblems } from '@/lib/accounting/row-problems';
import { toWireDate } from '@/lib/accounting/wire-date';
import { OPENING_MAX_LINES, OPENING_TEXT_MAX, openingBatchSchema } from './opening-contract';
import {
  AMEND_FAILURES,
  CREATE_FAILURES,
  DESCRIPTION_TOO_LONG,
  IMPORT_FAILURES,
  LINES_FAILURES,
  namedFailure,
  REASON_MIN,
  REASON_TOO_LONG,
  TRANSITION_FAILURES,
  type OpeningActionResult,
  type OpeningTransition,
} from './opening-failures';
import { OPENING_CSV_MAX_LENGTH } from './opening-csv';
import { rowProblemSummary } from './opening-problems';
import { readOpeningBatch } from './opening-service';

const COLLECTION = '/api/v1/accounting/opening-balances';
const RECORDS = '/accounting/opening-balances';
const UNEXPECTED = 'Something went wrong. Try again in a moment.';

const idempotencyKey = z.uuid();
const batchId = uuidSchema;
const rowVersion = z.coerce.number().int().min(0);
const DATE_INVALID = 'Enter a valid date.';
const description = z.string().trim().max(OPENING_TEXT_MAX, DESCRIPTION_TOO_LONG);
const reasonOptional = z.string().trim().max(OPENING_TEXT_MAX, REASON_TOO_LONG).optional();
const reasonRequired = z
  .string({ error: REASON_MIN })
  .trim()
  .min(3, REASON_MIN)
  .max(OPENING_TEXT_MAX, REASON_TOO_LONG);

const failed = (): OpeningActionResult => ({
  ok: false,
  formError: UNEXPECTED,
  fieldErrors: {},
  code: null,
  requestId: null,
});

/** A redirect or notFound keeps propagating; anything else becomes a safe failure. */
async function settle(run: () => Promise<OpeningActionResult>): Promise<OpeningActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return failed();
  }
}

/** Runs `call` and remembers the rows its refusal named, which `ActionResult` doesn't carry. */
function rowProblemCapture() {
  let captured: RowProblems | null = null;
  return {
    async run(call: () => Promise<unknown>): Promise<unknown> {
      try {
        return await call();
      } catch (error) {
        if (error instanceof BackendApiError) captured = error.rowProblems;
        throw error;
      }
    },
    attach(result: ActionResult): OpeningActionResult {
      return result.ok || captured === null ? result : { ...result, rowProblems: captured };
    },
    rows: () => captured,
  };
}

const createInput = z.object({
  idempotencyKey,
  openingDate: z.union([z.literal(''), z.iso.date(DATE_INVALID)]),
  description,
});

/** POST (`opening_balance.prepare`). Without a date the platform takes the day before the business date. */
export async function createOpeningBatchAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createInput, formData, async (input) => {
      const created = openingBatchSchema.parse(
        await apiPost(
          COLLECTION,
          {
            ...(input.openingDate === '' ? {} : { opening_date: toWireDate(input.openingDate) }),
            ...(input.description === '' ? {} : { description: input.description }),
          },
          input.idempotencyKey,
        ),
      );
      redirect(`${RECORDS}/${created.id}`);
    });
    return namedFailure(result, CREATE_FAILURES);
  });
}

const amendInput = z.object({
  idempotencyKey,
  batchId,
  rowVersion,
  openingDate: z.iso.date(DATE_INVALID),
  description,
});

/** PATCH: the date and description. A blank description is sent, because that is what clears it. */
export async function amendOpeningBatchAction(
  id: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('batchId', id);
  return settle(async () => {
    const result = await runServerAction(amendInput, formData, (input) =>
      apiPatch(
        `${COLLECTION}/${input.batchId}`,
        {
          row_version: input.rowVersion,
          opening_date: toWireDate(input.openingDate),
          description: input.description,
        },
        input.idempotencyKey,
      ),
    );
    return namedFailure(result, AMEND_FAILURES);
  });
}

const lineSchema = z.strictObject({
  branch_id: uuidSchema.optional(),
  account_id: uuidSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  side: z.enum(['DEBIT', 'CREDIT']),
  amount: z.string().regex(/^\d{1,17}(\.\d{1,6})?$/),
  exchange_rate: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,10})?$/)
    .optional(),
  subledger_item_count: z.number().int().min(1).optional(),
});

const jsonText = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: 'custom', message: UNEXPECTED });
    return z.NEVER;
  }
});

const linesInput = z.object({
  idempotencyKey,
  batchId,
  rowVersion,
  lines: jsonText.pipe(z.array(lineSchema).min(1).max(OPENING_MAX_LINES)),
});

/** PUT /lines: the whole set, replacing what the batch held, under the row version the editor read. */
export async function replaceOpeningLinesAction(
  id: string,
  _previous: OpeningActionResult | null,
  formData: FormData,
): Promise<OpeningActionResult> {
  formData.set('batchId', id);
  return settle(async () => {
    const refusal = rowProblemCapture();
    const result = await runServerAction(linesInput, formData, async (input) => {
      await refusal.run(() =>
        apiPut(
          `${COLLECTION}/${input.batchId}/lines`,
          { row_version: input.rowVersion, lines: input.lines },
          input.idempotencyKey,
        ),
      );
      refresh();
      redirect(`${RECORDS}/${input.batchId}`);
    });
    return refusal.attach(namedFailure(result, LINES_FAILURES));
  });
}

const importInput = z.object({
  idempotencyKey,
  batchId,
  rowVersion,
  // As JSON, because a form field's own line breaks are rewritten on the way.
  csv: jsonText.pipe(z.string().min(1).max(OPENING_CSV_MAX_LENGTH)),
});

/** POST /import: the file's text as it is, replacing every line. The platform judges its rows. */
export async function importOpeningLinesAction(
  id: string,
  _previous: OpeningActionResult | null,
  formData: FormData,
): Promise<OpeningActionResult> {
  formData.set('batchId', id);
  return settle(async () => {
    const refusal = rowProblemCapture();
    const result = await runServerAction(importInput, formData, async (input) => {
      await refusal.run(() =>
        apiPost(
          `${COLLECTION}/${input.batchId}/import`,
          { row_version: input.rowVersion, csv: input.csv },
          input.idempotencyKey,
        ),
      );
      refresh();
      redirect(`${RECORDS}/${input.batchId}`);
    });
    return refusal.attach(namedFailure(result, IMPORT_FAILURES));
  });
}

/** The verb that reaches the URL is re-derived from fixed literals, never passed through. */
function openingVerb(
  action: string,
): 'submit' | 'approve' | 'reject' | 'cancel' | 'cancel-stranded' | 'reverse' | null {
  switch (action) {
    case 'submit':
      return 'submit';
    case 'approve':
      return 'approve';
    case 'reject':
      return 'reject';
    case 'cancel':
      return 'cancel';
    case 'cancelStranded':
      return 'cancel-stranded';
    case 'reverse':
      return 'reverse';
    default:
      return null;
  }
}

const REASON_REQUIRED: readonly OpeningTransition[] = ['reject', 'cancelStranded', 'reverse'];

/** The status a content-judging act expects; the platform takes no row version on either. */
const JUDGED_FROM: Partial<Record<OpeningTransition, string>> = {
  submit: 'DRAFT',
  approve: 'PENDING_APPROVAL',
};

const transitionInput = (action: OpeningTransition) =>
  z.object({
    idempotencyKey,
    batchId,
    rowVersion,
    reason: REASON_REQUIRED.includes(action) ? reasonRequired : reasonOptional,
  });

/**
 * Submit, approve, reject, cancel, cancel stranded or reverse. Submit and approve judge the content,
 * and the platform can't tell whether it is the content the page showed, so the batch is read again
 * first and a newer version is refused as stale. That is only judged while the batch still waits for
 * the act: once it has moved on, the platform answers, so a retry replays its first success.
 */
export async function openingTransitionAction(
  id: string,
  action: OpeningTransition,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('batchId', id);
  const verb = openingVerb(action);
  if (verb === null) return failed();
  return settle(async () => {
    const refusal = rowProblemCapture();
    const result = await runServerAction(transitionInput(action), formData, async (input) => {
      const expected = JUDGED_FROM[action];
      if (expected !== undefined) {
        const now = await readOpeningBatch(input.batchId);
        if (now.status === expected && now.rowVersion !== input.rowVersion) {
          throw new BackendApiError(409, { code: 'accounting.opening_batch_stale' });
        }
      }
      await refusal.run(() =>
        apiPost(
          `${COLLECTION}/${input.batchId}/${verb}`,
          // Submit has no body on the platform.
          input.reason && action !== 'submit' ? { reason: input.reason } : {},
          input.idempotencyKey,
        ),
      );
    });
    const named = namedFailure(result, TRANSITION_FAILURES[action]);
    const rows = refusal.rows();
    return named.ok || rows === null
      ? named
      : { ...named, formError: `${named.formError} ${rowProblemSummary(rows)}` };
  });
}
