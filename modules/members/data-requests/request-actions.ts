'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '../applications/draft-input';
import { PATH } from './request-query';
import { DATA_REQUESTS_PATH, OUTCOMES } from './request-rules';
import { requestFormSchema, requestWire } from './request-schema';

const NO_DATE: Explained = [
  'member.business_date_missing',
  'The institution has no business date yet, so requests have no deadline. Ask your administrator to open the business date.',
];
const ANSWERED: Explained = [
  'data_subject_request.not_open',
  'This request was answered in the meantime. Reload the page.',
];
const CHECK = 'Check the highlighted fields and try again.';

const RECORD_EXPLAINED: readonly Explained[] = [
  NO_DATE,
  ['member.erased', "This person's details are already erased."],
  [
    'data_subject_request.received_on_invalid',
    CHECK,
    { receivedOn: "This is after the institution's business date." },
  ],
  [
    'data_subject_request.due_date_required',
    CHECK,
    { dueOn: 'The regulations set no period here, so enter the date the answer is due.' },
  ],
  [
    'data_subject_request.due_date_set_by_pack',
    CHECK,
    { dueOn: 'The regulations set another date. Leave this empty to use it.' },
  ],
  [
    'data_subject_request.due_date_invalid',
    CHECK,
    { dueOn: 'The due date is before the day the request came in.' },
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved. Look for it under Data requests before you record another.',
  ],
];

const recordInput = z
  .object({ idempotencyKey: z.uuid(), memberId: uuidSchema, values: z.string() })
  .transform((sent, context) => ({
    idempotencyKey: sent.idempotencyKey,
    memberId: sent.memberId,
    values: formValues(requestFormSchema)(sent, context),
  }));

/** Records what a member asks for. The request's own page opens. */
export async function recordDataRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(recordInput, formData, async (input) => {
      const recorded = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            PATH,
            { member_id: input.memberId, ...requestWire(input.values) },
            input.idempotencyKey,
          ),
        );
      redirect(`${DATA_REQUESTS_PATH}/${recorded.id}`);
    }),
    RECORD_EXPLAINED,
  );
}

const requestFields = { idempotencyKey: z.uuid(), requestId: uuidSchema };

const completeInput = z.object({
  ...requestFields,
  outcome: z.string().refine((value) => OUTCOMES.some((outcome) => outcome === value), {
    error: 'Choose how it ended.',
  }),
});

export async function completeDataRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(completeInput, formData, (input) =>
      apiPost(
        `${PATH}/${input.requestId}/complete`,
        { outcome_code: input.outcome },
        input.idempotencyKey,
      ),
    ),
    [ANSWERED],
  );
}

const refuseInput = z.object({
  ...requestFields,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function refuseDataRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(refuseInput, formData, (input) =>
      apiPost(`${PATH}/${input.requestId}/refuse`, { reason: input.reason }, input.idempotencyKey),
    ),
    [ANSWERED],
  );
}

const ERASE_EXPLAINED: readonly Explained[] = [
  ANSWERED,
  [
    'data_subject_request.approver_is_requester',
    'You recorded this request, so someone else must approve the erasure.',
  ],
  ['member.erasure_already_erased', "This person's details are already erased."],
  ['member.erasure_current_member', "A current member's details can't be erased."],
  [
    'member.erasure_application_in_progress',
    "The application is still being decided, so its details can't be erased yet.",
  ],
  [
    'member.erasure_retention_not_configured',
    'The institution has not said how long it keeps a former member’s details, so none can be erased. Ask your administrator to set it under Settings.',
  ],
  [
    'member.erasure_retention_not_elapsed',
    "This former member's details have to be kept for longer. Refuse the request, or leave it open until then.",
  ],
  [
    'member.erasure_confirmation_mismatch',
    'What you typed does not match. Nothing was erased.',
    { confirmation: 'Type it exactly as the request shows it.' },
  ],
];

const eraseInput = z.object({
  ...requestFields,
  confirmation: z.string().trim().min(1, 'Type it exactly as the request shows it.').max(400),
});

/** Erases the member's details for good, by a second person who types whose they are. */
export async function eraseMember(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(eraseInput, formData, (input) =>
      apiPost(
        `${PATH}/${input.requestId}/approve-erasure`,
        { confirmation: input.confirmation },
        input.idempotencyKey,
      ),
    ),
    ERASE_EXPLAINED,
  );
}
