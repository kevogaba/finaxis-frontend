'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from './draft-input';

const EXPLAINED: readonly Explained[] = [
  [
    'member.stale',
    'This application changed after you opened this page. Nothing was done. Close this and reload the page.',
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
  [
    'member.not_withdrawable',
    'This application has moved on, so it can no longer be withdrawn. Close this and reload the page.',
  ],
];

const reasonInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  /** The version the page showed: an act on another one is refused. */
  rowVersion: z.coerce.number().int().min(0),
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** Gives up a draft or an approved application. It can't be opened again. */
export async function withdrawApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `/api/v1/members/${input.memberId}/withdraw`,
        { row_version: input.rowVersion, reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}
