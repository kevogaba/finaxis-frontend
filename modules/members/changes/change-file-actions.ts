'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { derivedKey } from '@/lib/api/derived-key';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { DOCUMENTS_EXPLAINED } from '../applications/documents-explained';
import { documentFile, uploadPath } from '../applications/documents-schema';
import {
  draftInput,
  explainAll,
  explainProposal,
  type Explained,
} from '../applications/draft-input';
import { changeFileSchema } from './change-file-schema';
import { changeHref } from './change-query';

const proposedSchema = z.object({ id: uuidSchema, row_version: z.number().int() });

const FILES_EXPLAINED: readonly Explained[] = [
  [
    'member.change_not_pending',
    'This change was already decided or withdrawn, so its files stay as they are.',
  ],
  ['member.change_not_proposer', 'Only the person who proposed this change can change its files.'],
  [
    'member.change_stale',
    'This change was altered after you opened this page. Nothing was saved. Go back to it and try again.',
  ],
  [
    'member.change_documents_not_declared',
    'This change was proposed without documents. Withdraw it, and propose it again.',
  ],
  [
    'member.document_limit_reached',
    'There would be more than five documents of this type.',
    { replaces: 'Choose the document that this one takes the place of.' },
  ],
  [
    'member.document_replacement_invalid',
    'The document you chose is no longer on record. Nothing was saved.',
    { replaces: 'Choose another, or none.' },
  ],
  ['idempotency_key_reused', 'Your first try was saved. See the documents of the change.'],
];

/**
 * One file for a change. Without a change to add it to, it is proposed as one of documents alone:
 * two writes, each with a key of its own, so a retry after a refused file finds the change it made.
 */
export async function addChangeFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = z.object({ file: documentFile, changeId: uuidSchema.optional() });
  const proposed: { id?: string } = {};
  const result = await runServerAction(
    z.intersection(draftInput(changeFileSchema), fields),
    formData,
    async ({ memberId, rowVersion, idempotencyKey, values, file, changeId }) => {
      const changes = `/api/v1/members/${memberId}/changes`;
      const change = changeId
        ? { id: changeId, row_version: rowVersion }
        : proposedSchema.parse(
            await apiPost(changes, { row_version: rowVersion, documents: true }, idempotencyKey),
          );
      if (!changeId) proposed.id = change.id;
      const replaces = values.replaces && `&replaces=${values.replaces}`;
      await apiPostFile(
        `${changes}/${change.id}${uploadPath(values, change.row_version)}${replaces}`,
        file,
        derivedKey(idempotencyKey, 'file'),
      );
      refresh();
      redirect(changeHref(memberId, change.id));
    },
  );
  const explained = explainAll(explainAll(result, DOCUMENTS_EXPLAINED), FILES_EXPLAINED);
  if (explained.ok || proposed.id === undefined) return explainProposal(formData, explained);
  return {
    ...explained,
    formError: `${explained.formError.replace(' Nothing was saved.', '')} The change was proposed without it: try again here, or add the document from Changes.`,
  };
}

const removeInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  changeId: uuidSchema,
  documentId: uuidSchema,
  /** The change's version, not the member's. */
  rowVersion: z.coerce.number().int().min(0),
});

/** Takes one file off a change, by who proposed it. */
export async function removeChangeFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(removeInput, formData, async (input) => {
    await apiPost(
      `/api/v1/members/${input.memberId}/changes/${input.changeId}/documents/${input.documentId}/remove`,
      { row_version: input.rowVersion },
      input.idempotencyKey,
    );
  });
  return explainAll(result, FILES_EXPLAINED);
}
