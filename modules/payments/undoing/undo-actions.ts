'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { UNDO_REQUESTS_API } from './undo-query';

const reason = z
  .string()
  .trim()
  .min(1, 'Enter a reason.')
  .max(500, 'Keep the reason to 500 characters.');
const askInput = z.object({ idempotencyKey: z.uuid(), receiptId: uuidSchema, reason });
const actInput = z.object({ idempotencyKey: z.uuid(), requestId: uuidSchema });
const rejectInput = actInput.extend({ reason });

/** Why a receipt can't be undone, whether it is asked for or approved. */
const NOT_UNDOABLE: readonly Explained[] = [
  [
    'payments.receipt_cash_session_over',
    'The till that took this cash has closed its day, so it can’t be undone.',
  ],
  ['payments.receipt_wrong_status', 'This receipt changed and can’t be undone. Reload the page.'],
  [
    'payments.receipt_matched',
    'A bank statement shows this money, so it isn’t undone. Say whose it is, or return it.',
  ],
  [
    'payments.checkoff_receipt_used',
    'Members were credited from this payment already. Undo each member’s own receipt instead.',
  ],
  [
    'payments.suspense_resolution_already_requested',
    'Somebody already said whose money this is, and that waits for a decision.',
  ],
];

/** Asks for a receipt to be undone. Nothing moves until a second person approves. */
export async function askToUndo(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, (input) =>
      apiPost(
        `/api/v1/receipts/${input.receiptId}/reversals`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      ...NOT_UNDOABLE,
      [
        'payments.receipt_reversal_already_requested',
        'Somebody already asked to undo this receipt. Reload the page.',
      ],
    ],
  );
}

const NOT_PENDING: Explained = [
  'payments.receipt_reversal_not_pending',
  'This was already decided or withdrawn. Reload the page.',
];

/** Undoes the receipt and everything it paid. */
export async function approveUndo(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    explainPosting(
      await runServerAction(actInput, formData, (input) =>
        apiPost(`${UNDO_REQUESTS_API}/${input.requestId}/approve`, {}, input.idempotencyKey),
      ),
      'this',
    ),
    [
      NOT_PENDING,
      ...NOT_UNDOABLE,
      [
        'payments.receipt_reversal_self_decision',
        'You asked for this, so a colleague must approve it.',
      ],
      [
        'accounting.journal_self_reversal',
        'You recorded this receipt, so a colleague must undo it.',
      ],
      [
        'accounting.authority_limit_exceeded',
        'This amount is above what you may undo. Ask somebody with a higher limit.',
      ],
      [
        'payments.held_money_insufficient',
        'Money this receipt left with the institution was used since, so it can’t be undone.',
      ],
      ['payments.business_day_not_open', 'The business day is not open, so nothing is undone.'],
    ],
  );
}

export async function rejectUndo(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${UNDO_REQUESTS_API}/${input.requestId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      NOT_PENDING,
      ['payments.receipt_reversal_self_decision', 'You asked for this. Withdraw it instead.'],
    ],
  );
}

export async function withdrawUndo(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${UNDO_REQUESTS_API}/${input.requestId}/withdraw`, {}, input.idempotencyKey),
    ),
    [
      NOT_PENDING,
      ['payments.receipt_reversal_not_requester', 'Only the person who asked can withdraw this.'],
    ],
  );
}
