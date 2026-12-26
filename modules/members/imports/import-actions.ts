'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPostFile } from '@/lib/api/tenant-api';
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
