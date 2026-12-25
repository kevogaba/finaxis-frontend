'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '../applications/draft-input';
import { consentFormSchema, consentWire } from './consent-schema';

const EXPLAINED: readonly Explained[] = [
  [
    'member.erased',
    "This person's details were erased on request, so nothing more can be recorded about them.",
  ],
  [
    'member.consent_wording_invalid',
    'The version of the wording has a character that is not accepted.',
    { wording: 'Use letters, digits, dots, hyphens and underscores only.' },
  ],
  [
    // An entry can't be taken back, so a second one must be a choice.
    'idempotency_key_reused',
    'Your first try was saved. Look for it under Consent before you record another.',
  ],
];

const input = z
  .object({ idempotencyKey: z.uuid(), memberId: uuidSchema, values: z.string() })
  .transform((sent, context) => ({
    idempotencyKey: sent.idempotencyKey,
    memberId: sent.memberId,
    values: formValues(consentFormSchema)(sent, context),
  }));

/** Adds one entry; the platform keeps every one, and none can be changed. */
export async function recordConsent(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(input, formData, async (sent) => {
    await apiPost(
      `/api/v1/members/${sent.memberId}/consents`,
      consentWire(sent.values),
      sent.idempotencyKey,
    );
    refresh();
    redirect(`/members/${sent.memberId}/consents`);
  });
  return explainAll(result, EXPLAINED);
}
