'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { DOCUMENTS_EXPLAINED } from '../applications/documents-explained';
import { documentFile } from '../applications/documents-schema';
import { draftInput, explainAll, type Explained } from '../applications/draft-input';
import { setupProblem } from '../applications/readiness-rules';
import { exitsHref } from './exit-query';
import { exitFormSchema, exitWire, resolutionFormSchema } from './exit-schema';

const EXPLAINED: readonly Explained[] = [
  [
    'member.exit_not_allowed',
    "Only an active, dormant or suspended member can leave, and this member's status changed since this page opened.",
  ],
  [
    'member.exit_kind_not_allowed',
    'Only a person can be recorded as having died.',
    { kind: 'Choose another reason.' },
  ],
  [
    'member.exit_notice_date_invalid',
    "The notice can't have been given on this day.",
    { noticeGivenOn: 'Enter a day from when they became a member until today.' },
  ],
  [
    'member.exit_resolution_invalid',
    "The reference can't be kept as it is.",
    { resolutionReference: 'Use letters, digits and ordinary signs only.' },
  ],
  ['member.exit_evidence_not_allowed', "This isn't evidence of this kind of exit."],
  [
    'member.status_request_pending',
    'A status change of this member is waiting, and has to be decided first. See it under Status changes.',
  ],
  ['member.exit_not_pending', 'This exit was already completed or withdrawn.'],
  [
    'member.exit_notice_not_ended',
    'The notice has not ended yet, so this exit can’t be completed.',
  ],
  [
    'member.exit_evidence_missing',
    'This exit can’t be completed without its evidence. Add it first.',
  ],
  [
    'member.exit_not_cleared',
    'This member still has something open with the institution. Reload the page to see what.',
  ],
  [
    'member.change_pending',
    'A change to this member is waiting, and has to be decided first. See it under Changes.',
  ],
  ['member.exit_stale', 'This exit changed since you opened it. Reload the page.'],
  ['member.exit_withdrawal_pending', 'A request to withdraw this exit is already waiting.'],
  ['member.exit_withdrawal_not_pending', 'This request was already decided or taken back.'],
  ['member.exit_withdrawal_not_requester', 'Only the person who asked can take this back.'],
  [
    'member.exit_checker_is_requester',
    'You asked to withdraw this exit, so somebody else has to decide.',
  ],
  ['member.business_date_missing', 'The institution has no business date yet, so this must wait.'],
  ['member.stale', 'This record changed since you opened this page. Nothing was saved.'],
  ['member.erased', "This person's details were erased, so nothing more can be done here."],
];

/** What means something else when the exit is completed. */
const COMPLETE_EXPLAINED: readonly Explained[] = [
  [
    'member.exit_checker_is_requester',
    'You recorded this exit or its evidence, so somebody else has to complete it.',
  ],
  [
    'member.exit_withdrawal_pending',
    'A request to withdraw this exit is waiting, and has to be decided first.',
  ],
];

const pathOf = (memberId: string) => `/api/v1/members/${memberId}/exits`;
const exitId = z.object({ exitId: uuidSchema });

/** Records that a member leaves. They are leaving from now on. */
export async function recordExit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = explainAll(
    await runServerAction(draftInput(exitFormSchema), formData, async (input) => {
      await apiPost(
        pathOf(input.memberId),
        { ...exitWire(input.values), row_version: input.rowVersion },
        input.idempotencyKey,
      );
      refresh();
      redirect(exitsHref(input.memberId));
    }),
    EXPLAINED,
  );
  if (result.ok || !result.code) return result;
  const setup = setupProblem(result.code);
  return setup === null
    ? result
    : {
        ...result,
        formError: `This exit can't be recorded yet: ${setup}. Ask your administrator to put that right.`,
      };
}

/** The file that proves the open exit: a signed form, or a record of the death. */
export async function addExitDocument(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = exitId.extend({
    file: documentFile,
    documentType: z.enum(['SIGNED_FORM', 'DEATH_RECORD']),
  });
  const result = await runServerAction(
    z.intersection(draftInput(z.object({})), fields),
    formData,
    async (input) => {
      await apiPostFile(
        `${pathOf(input.memberId)}/${input.exitId}/documents/${input.documentType}?row_version=${input.rowVersion}`,
        input.file,
        input.idempotencyKey,
      );
      refresh();
      redirect(exitsHref(input.memberId));
    },
  );
  return explainAll(explainAll(result, DOCUMENTS_EXPLAINED), EXPLAINED);
}

/** The resolution that expelled the member. */
export async function saveResolution(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z.intersection(draftInput(resolutionFormSchema), exitId),
      formData,
      async (input) => {
        await apiPost(
          `${pathOf(input.memberId)}/${input.exitId}/resolution`,
          {
            row_version: input.rowVersion,
            resolution_reference: input.values.resolutionReference,
          },
          input.idempotencyKey,
        );
        refresh();
        redirect(exitsHref(input.memberId));
      },
    ),
    EXPLAINED,
  );
}

const actInput = exitId.extend({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  /** The exit's version, not the member's. */
  rowVersion: z.coerce.number().int().min(0),
});
const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const act = async (path: string, formData: FormData) =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(
        `${pathOf(input.memberId)}/${input.exitId}/${path}`,
        { row_version: input.rowVersion },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
const actWithReason = async (path: string, formData: FormData) =>
  explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `${pathOf(input.memberId)}/${input.exitId}/${path}`,
        { row_version: input.rowVersion, reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );

/** The member leaves for good. */
export async function completeExit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act('complete', formData), COMPLETE_EXPLAINED);
}

/** Withdraws the exit: at once while the notice runs, and by a second person after it. */
export async function withdrawExit(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return actWithReason('withdraw', formData);
}

/** The exit ends, and the member is what they were before it. */
export async function approveWithdrawal(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('withdrawal/approve', formData);
}

/** The exit goes on. */
export async function rejectWithdrawal(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return actWithReason('withdrawal/reject', formData);
}

/** Takes back a request to withdraw, by who asked. The exit goes on. */
export async function takeBackWithdrawal(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return act('withdrawal/cancel', formData);
}
