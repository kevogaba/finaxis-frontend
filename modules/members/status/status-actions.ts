'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '../applications/draft-input';
import { STATUS_KINDS } from './status-query';

const RELOAD = 'Close this and reload the page.';
const EXPLAINED: readonly Explained[] = [
  [
    'member.status_request_not_allowed',
    `The member's status changed since this page opened, so this no longer applies. ${RELOAD}`,
  ],
  [
    'member.status_request_pending',
    `A status change of this member is already waiting for a decision. ${RELOAD}`,
  ],
  ['member.status_request_not_pending', `This was already decided or withdrawn. ${RELOAD}`],
  ['member.status_request_stale', `This changed since you opened it. ${RELOAD}`],
  ['member.status_checker_is_requester', 'You asked for this, so somebody else has to decide.'],
  ['member.status_request_not_requester', 'Only the person who asked can withdraw this.'],
  ['member.stale', `The record changed since you opened it. ${RELOAD}`],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
];

const reason = z
  .string()
  .trim()
  .min(3, 'Give a reason of at least 3 characters.')
  .max(500, 'Keep the reason to 500 characters.');
const memberInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  /** The member's version when asking, the request's when deciding. */
  rowVersion: z.coerce.number().int().min(0),
});
const actInput = memberInput.extend({ requestId: uuidSchema });

const pathOf = (memberId: string) => `/api/v1/members/${memberId}/status-requests`;

/** Asks for a member to be suspended, or for the way back. Somebody else decides. */
export async function askStatusChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      memberInput.extend({ kind: z.enum(STATUS_KINDS), reason }),
      formData,
      (input) =>
        apiPost(
          pathOf(input.memberId),
          { kind: input.kind, reason: input.reason, row_version: input.rowVersion },
          input.idempotencyKey,
        ),
    ),
    EXPLAINED,
  );
}

const act = async (name: 'approve' | 'withdraw', formData: FormData) =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(
        `${pathOf(input.memberId)}/${input.requestId}/${name}`,
        { row_version: input.rowVersion },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );

/** Applies the change at once. */
export async function approveStatusChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('approve', formData);
}

/** Takes back a request, by who asked. */
export async function withdrawStatusChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('withdraw', formData);
}

/** Refuses the change: the member stays as they are. */
export async function rejectStatusChange(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput.extend({ reason }), formData, (input) =>
      apiPost(
        `${pathOf(input.memberId)}/${input.requestId}/reject`,
        { row_version: input.rowVersion, reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}
