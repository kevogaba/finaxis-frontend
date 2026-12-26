'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '../applications/draft-input';
import { importHref } from './import-query';
import { importFormSchema } from './import-schema';

const NOT_TEXT: Explained[1] = "This file isn't text, so it can't be read. Nothing was saved.";
const SAVE_AS_CSV = { file: 'Save the sheet as “CSV UTF-8”, then choose it again.' };

const UPLOAD_EXPLAINED: readonly Explained[] = [
  [
    'member.import_already_open',
    'Another import is still open. It has to be finished or withdrawn first. See it under Imports.',
  ],
  [
    'member.business_date_missing',
    'The institution has no business date yet, so members can’t be imported.',
  ],
  ['document_store.content_mismatch', NOT_TEXT, SAVE_AS_CSV],
  ['document_store.type_not_allowed', NOT_TEXT, SAVE_AS_CSV],
  [
    'document_store.empty',
    'This file is empty. Nothing was saved.',
    { file: 'Choose another file.' },
  ],
  [
    'document_store.unavailable',
    "Files can't be saved right now. Nothing was imported. Try again in a few minutes.",
  ],
  [
    'request_body_too_large',
    'This file is too large. Nothing was saved.',
    { file: 'Choose a file of at most 5 MB, or split it.' },
  ],
  ['idempotency_key_reused', 'Your first try was saved. Look for it under Imports.'],
];

/** Uploads a file of members, which the platform then checks. */
export async function uploadImport(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      importFormSchema.extend({ idempotencyKey: z.uuid() }),
      formData,
      async ({ file, idempotencyKey }) => {
        const answer = await apiPostFile(
          '/api/v1/member-imports',
          // The browser's name for the type depends on the computer, and the platform takes one.
          new File([file], 'members.csv', { type: 'text/csv' }),
          idempotencyKey,
        );
        const { id } = z.object({ id: uuidSchema }).parse(answer);
        refresh();
        redirect(importHref(id));
      },
    ),
    UPLOAD_EXPLAINED,
  );
}

const RELOAD = 'Close this and reload the page.';
const ACT_EXPLAINED: readonly Explained[] = [
  ['member.import_not_open', `This import was already decided, withdrawn or finished. ${RELOAD}`],
  ['member.import_stale', `This import changed since you opened it. ${RELOAD}`],
  ['member.import_checker_is_author', 'You uploaded this file, so somebody else has to decide.'],
  ['member.import_not_author', 'Only the person who uploaded this file can withdraw it.'],
];

const actInput = z.object({
  idempotencyKey: z.uuid(),
  importId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
});
type ActInput = z.output<typeof actInput>;

const send = (verb: string, { importId, rowVersion, idempotencyKey }: ActInput, reason?: string) =>
  apiPost(
    `/api/v1/member-imports/${importId}/${verb}`,
    { row_version: rowVersion, ...(reason === undefined ? {} : { reason }) },
    idempotencyKey,
  );

/** Lets the platform add the file's members, all of them or none. */
export async function approveImport(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) => send('approve', input)),
    ACT_EXPLAINED,
  );
}

/** Refuses the file, which destroys it. */
export async function rejectImport(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      actInput.extend({
        reason: z
          .string()
          .trim()
          .min(3, 'Give a reason of at least 3 characters.')
          .max(500, 'Keep the reason to 500 characters.'),
      }),
      formData,
      ({ reason, ...input }) => send('reject', input, reason),
    ),
    ACT_EXPLAINED,
  );
}

/** Takes the file back, which destroys it. */
export async function withdrawImport(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) => send('withdraw', input)),
    ACT_EXPLAINED,
  );
}
