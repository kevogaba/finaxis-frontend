'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { load, type Loaded } from '@/lib/api/load';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  getPostedJournalByNumber,
  isPostedJournalNotFound,
} from '@/modules/accounting/posted-journals/posted-service';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { listPayouts } from '../payouts/payout-service';
import { listReceipts } from '../receipts/receipt-service';
import { NEEDS, RESOLUTION_OF, settleSchema, type SettleValues } from './difference-form';
import { DIFFERENCES_API } from './difference-query';
import type { Answer } from './difference-rules';

const NOTHING = 'Nothing was settled.';

const input = z
  .object({ idempotencyKey: z.uuid(), differenceId: uuidSchema, values: z.string() })
  .transform((sent, context) => ({ ...sent, values: formValues(settleSchema)(sent, context) }));

const UNKNOWN: Record<keyof typeof NEEDS, string> = {
  RECEIPT: 'No receipt you can view has this number.',
  PAYOUT: 'No payout you can view has this number.',
  FILE: 'Choose the payment file.',
  JOURNAL: 'No journal has this number.',
};

const only = (items: readonly { id: string }[]) => (items.length === 1 ? items[0]?.id : undefined);

/** The ID behind the number that was typed. */
async function lookUp(
  answer: keyof typeof NEEDS,
  values: SettleValues,
): Promise<Loaded<string | undefined>> {
  const one = { page: 0, size: 2 };
  if (answer === 'RECEIPT') {
    return load(
      listReceipts({ number: values.receiptNumber, ...one }).then(({ items }) => only(items)),
    );
  }
  if (answer === 'PAYOUT') {
    return load(
      listPayouts({ number: values.payoutNumber, ...one }).then(({ items }) => only(items)),
    );
  }
  if (answer === 'FILE') return { ok: true, value: values.fileId };
  const read = await load(getPostedJournalByNumber(values.journalNumber));
  if (read.ok) return { ok: true, value: read.value.id };
  return isPostedJournalNotFound(read.problem.code) ? { ok: true, value: undefined } : read;
}

const KINDS = { RECEIPT: 'RECEIPT', PAYOUT: 'PAYOUT', FILE: 'PAYOUT_BATCH' } as const;

function explanations(field: string | null): Explained[] {
  const at = (message: string) => (field === null ? {} : { [field]: message });
  return [
    [
      'payments.reconciliation_not_independent',
      `You had a part in this money: you recorded it, imported the statement, or posted to this account since it was last compared. ${NOTHING} Ask somebody else to settle it.`,
    ],
    [
      'payments.reconciliation_already_resolved',
      'This was settled already. Reload the page to see how.',
    ],
    [
      'payments.reconciliation_resolution_invalid',
      `This answer doesn't fit the difference. ${NOTHING}`,
      { answer: 'Choose another answer.' },
    ],
    [
      'payments.reconciliation_record_unknown',
      `This account has no such record that moved money this way. ${NOTHING}`,
      at('It is of another account, or the money went the other way.'),
    ],
    [
      'payments.reconciliation_record_mismatch',
      `This can't be what the statement shows. ${NOTHING}`,
      at('It has another amount, or another line of a statement shows it already.'),
    ],
    [
      'payments.reconciliation_journal_unknown',
      `This journal doesn't touch this account, or it was reversed. ${NOTHING}`,
      at('Not on this account.'),
    ],
    [
      'payments.reconciliation_journal_mismatch',
      `This journal can't settle it. ${NOTHING}`,
      at(
        'It records another amount, belongs to a payment recorded here, or settled another difference.',
      ),
    ],
    [
      'payments.reconciliation_not_reversed',
      `What we recorded still stands. ${NOTHING}`,
      { answer: 'Undo it on its own page first, then come back.' },
    ],
    ['idempotency_key_reused', 'Your first try was saved. Reload the page to see it.'],
  ];
}

/** Says what a difference was. It moves no money. */
export async function settleDifference(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search: { failed: ActionResult | null; field: string | null } = {
    failed: null,
    field: null,
  };
  const result = await runServerAction(input, formData, async (sent) => {
    const { differenceId, values, idempotencyKey } = sent;
    const answer = values.answer as Answer;
    let id: string | undefined;
    if (answer in NEEDS) {
      const needed = answer as keyof typeof NEEDS;
      search.field = NEEDS[needed];
      const read = await lookUp(needed, values);
      id = read.ok ? read.value : undefined;
      if (id === undefined) {
        search.failed = {
          ok: false,
          formError: read.ok
            ? 'Check the highlighted field and try again.'
            : `We couldn't look this up. ${NOTHING} Try again in a moment.`,
          fieldErrors: read.ok ? { [search.field]: UNKNOWN[needed] } : {},
          code: read.ok ? 'validation_failed' : read.problem.code,
          requestId: null,
        };
        return;
      }
    }
    await apiPost(
      `${DIFFERENCES_API}/${differenceId}/resolve`,
      {
        resolution: RESOLUTION_OF[answer],
        record:
          answer in KINDS ? { kind: KINDS[answer as keyof typeof KINDS], record_id: id } : null,
        journal_id: answer === 'JOURNAL' ? id : null,
        note: values.note,
      },
      idempotencyKey,
    );
  });
  return search.failed ?? explainAll(result, explanations(search.field));
}
