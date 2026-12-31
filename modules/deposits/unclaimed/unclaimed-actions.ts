'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { DOCUMENTS_EXPLAINED } from '@/modules/members/applications/documents-explained';
import { documentFile } from '@/modules/members/applications/documents-schema';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { PRODUCT_RULES } from '../withdrawals/withdrawal-rules';
import { UNCLAIMED_API } from './unclaimed-query';
import { casePath } from './unclaimed-rules';

const RELOAD = 'Reload the page to see where it is now.';

const EXPLAINED: readonly Explained[] = [
  ['deposits.unclaimed_state_invalid', `Somebody already moved this on. ${RELOAD}`],
  [
    'deposits.unclaimed_notice_invalid',
    'Check the days, then try again.',
    {
      memberToldOn: 'Enter a day since the savings are unclaimed, and not after the business date.',
    },
  ],
  ['deposits.unclaimed_notice_running', 'The days of the notice are not over yet.'],
  ['deposits.unclaimed_minute_required', 'Attach the minute of the general meeting first.'],
  ['deposits.unclaimed_self_decision', 'You proposed this, so someone else must decide it.'],
  ['deposits.unclaimed_not_proposer', 'Only the person who proposed this can take it back.'],
  [
    'deposits.unclaimed_member_returned',
    'The member used the account since, so the money stays theirs. Ask to bring the account back into use.',
  ],
  [
    'deposits.unclaimed_account_not_ready',
    'The account is frozen or empty, or part of its money is held. Open the account to see which.',
  ],
  [
    'deposits.unclaimed_reference_invalid',
    'Check the reference, then try again.',
    { reference: 'Enter the authority’s reference, in at most 200 characters.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
];

const explain = (result: ActionResult) =>
  explainPosting(explainAll(result, EXPLAINED), 'this', PRODUCT_RULES);

const target = { idempotencyKey: z.uuid(), caseId: uuidSchema };
const day = z.union([z.literal(''), z.iso.date('Choose a day.')]);
const wireDay = (value: string) => (value === '' ? null : toWireDate(value));

const noticeInput = z
  .object({ ...target, memberToldOn: day, kinToldOn: day })
  .refine(({ memberToldOn, kinToldOn }) => memberToldOn !== '' || kinToldOn !== '', {
    path: ['memberToldOn'],
    error: 'Enter the day the member or their next of kin was told.',
  });

/** Records who was told, and when. A day left out keeps the one recorded before. */
export async function recordNotice(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(noticeInput, formData, (input) =>
      apiPost(
        `${UNCLAIMED_API}/${input.caseId}/notices`,
        { member_told_on: wireDay(input.memberToldOn), kin_told_on: wireDay(input.kinToldOn) },
        input.idempotencyKey,
      ),
    ),
  );
}

const minuteInput = z.object({ ...target, file: documentFile });

/** Attaches the minute in place of an earlier one, which the platform destroys. */
export async function attachCaseMinute(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(minuteInput, formData, async (input) => {
    await apiPostFile(
      `${UNCLAIMED_API}/${input.caseId}/meeting-minute`,
      input.file,
      input.idempotencyKey,
    );
    refresh();
    redirect(casePath(input.caseId));
  });
  return explainAll(explainAll(result, DOCUMENTS_EXPLAINED), EXPLAINED);
}

const actInput = z.object(target);
const act = async (
  verb: 'propose' | 'withdraw' | 'approve',
  formData: FormData,
): Promise<ActionResult> =>
  explain(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${UNCLAIMED_API}/${input.caseId}/${verb}`, {}, input.idempotencyKey),
    ),
  );

export async function proposeCase(_previous: ActionResult | null, formData: FormData) {
  return act('propose', formData);
}
export async function withdrawCase(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}
export async function approveCase(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

const rejectInput = z.object({
  ...target,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectCase(_previous: ActionResult | null, formData: FormData) {
  return explain(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${UNCLAIMED_API}/${input.caseId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
  );
}

const reclaimInput = z.object({
  ...target,
  reference: z
    .string()
    .trim()
    .min(1, 'Enter the authority’s reference.')
    .max(200, 'Use at most 200 characters.'),
});

/** Records that the member claimed the money from the authority. */
export async function recordClaim(_previous: ActionResult | null, formData: FormData) {
  return explain(
    await runServerAction(reclaimInput, formData, (input) =>
      apiPost(
        `${UNCLAIMED_API}/${input.caseId}/reclaim`,
        { external_reference: input.reference },
        input.idempotencyKey,
      ),
    ),
  );
}
