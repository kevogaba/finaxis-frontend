'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '../applications/draft-input';
import { proofOf } from './verification-rules';

const input = z
  .object({
    idempotencyKey: z.uuid(),
    memberId: uuidSchema,
    identifierId: uuidSchema,
    identifierType: z.string().transform((type, context) => {
      const proof = proofOf(type);
      if (proof !== null) return proof;
      context.addIssue({ code: 'custom', message: 'No document proves this.' });
      return z.NEVER;
    }),
    rowVersion: z.coerce.number().int().min(0),
    outcome: z.enum(['VERIFIED', 'NOT_VERIFIED']),
    documentNumber: z.string().trim().max(254).optional(),
  })
  .refine(({ outcome, documentNumber }) => outcome === 'NOT_VERIFIED' || Boolean(documentNumber), {
    path: ['documentNumber'],
    error: 'Type the number as it is on the document.',
  });

const MISMATCH = 'This is not the number recorded.';
const RELOAD = 'Close this and reload the page.';
const EXPLAINED: readonly Explained[] = [
  [
    'member.identifier_mismatch',
    'Nothing was recorded. Read the number again. If the document really shows another one, choose that it doesn’t match.',
    { documentNumber: MISMATCH },
  ],
  [
    'member.verifier_is_maker',
    'These are details you brought in or submitted, so somebody else has to check them.',
  ],
  [
    'member.not_submitted',
    `This application is no longer waiting for its identity checks. ${RELOAD}`,
  ],
  [
    'member.verification_not_open',
    `This member is no longer in the society, so their numbers are not checked. ${RELOAD}`,
  ],
  ['member.identifier_already_verified', `This number was already verified. ${RELOAD}`],
  [
    'member.stale',
    `This record changed after you opened this page. Nothing was recorded. ${RELOAD}`,
  ],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
  ['resource_not_found', `This number was changed or removed. ${RELOAD}`],
];

/** Records one check of an identity number against the document that proves it. */
export async function recordIdentityCheck(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(input, formData, (check) =>
      apiPost(
        `/api/v1/members/${check.memberId}/identifiers/${check.identifierId}/verifications`,
        {
          row_version: check.rowVersion,
          outcome: check.outcome,
          document_seen: check.identifierType,
          ...(check.outcome === 'VERIFIED' && { document_number: check.documentNumber }),
        },
        check.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}
