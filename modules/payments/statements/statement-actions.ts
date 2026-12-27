'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { toQueryString } from '@/lib/api/query-string';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { statementFormSchema } from './statement-form';
import { STATEMENTS_API } from './statement-query';
import { statementPath } from './statement-rules';

const NOTHING = 'Nothing was imported.';
const NOT_TEXT: Explained[1] = `This file can't be read as a statement. ${NOTHING}`;
const OTHER_FILE = { file: 'Choose the file the bank or the mobile money service gave you.' };

const EXPLAINED: readonly Explained[] = [
  [
    'payments.statement_duplicate',
    `This file was imported for this account before. ${NOTHING}`,
    { file: 'Imported before.' },
  ],
  [
    'payments.statement_profile_missing',
    `This account has no statement layout, so its statements can't be read. ${NOTHING}`,
    { accountId: 'Give this account a statement layout first.' },
  ],
  [
    'payments.settlement_account_not_approved',
    `This account is no longer in use. ${NOTHING}`,
    { accountId: 'No longer in use.' },
  ],
  [
    'payments.statement_period_invalid',
    'Check the days the statement covers.',
    { to: 'A file covers 1 to 366 days.' },
  ],
  ['document_store.content_mismatch', NOT_TEXT, OTHER_FILE],
  ['document_store.type_not_allowed', NOT_TEXT, OTHER_FILE],
  ['document_store.empty', `This file is empty. ${NOTHING}`, { file: 'Choose another file.' }],
  [
    'document_store.unavailable',
    `Files can't be saved right now. ${NOTHING} Try again in a few minutes.`,
  ],
  [
    'request_body_too_large',
    `This file is too large. ${NOTHING}`,
    { file: 'Import a shorter period at a time.' },
  ],
  ['idempotency_key_reused', 'Your first try was imported. Look for it under Statements.'],
];

const uploadInput = z
  .object({ idempotencyKey: z.uuid(), values: z.string(), file: z.instanceof(File) })
  .transform(({ values, file, ...input }, context) => ({
    ...input,
    values: formValues(
      z.preprocess((form) => ({ ...(form as object), file }), statementFormSchema),
    )({ values }, context),
  }));

/** Imports the statement of one account and opens it. The platform reads the file afterwards. */
export async function importStatement(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(uploadInput, formData, async ({ values, idempotencyKey }) => {
      const { id } = z.object({ id: uuidSchema }).parse(
        await apiPostFile(
          `/api/v1/tenant/settlement-accounts/${values.accountId}/statement-imports${toQueryString({
            period_from: toWireDate(values.from),
            period_to: toWireDate(values.to),
          })}`,
          // The platform takes one type, whatever the browser calls the file's.
          new File([values.file], 'statement', { type: 'application/octet-stream' }),
          idempotencyKey,
        ),
      );
      redirect(statementPath(id));
    }),
    EXPLAINED,
  );
}

/** Has the lines that nothing explains yet compared with the books again. */
export async function matchAgain(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z.object({ idempotencyKey: z.uuid(), statementId: uuidSchema }),
      formData,
      ({ statementId, idempotencyKey }) =>
        apiPost(`${STATEMENTS_API}/${statementId}/match`, {}, idempotencyKey),
    ),
    [
      [
        'payments.statement_not_waiting',
        'No line of this statement waits any more. Close this and reload the page.',
      ],
    ],
  );
}
