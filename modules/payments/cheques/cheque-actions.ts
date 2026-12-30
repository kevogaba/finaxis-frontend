'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { ANY_MONEY, findMember, NO_SUCH_MEMBER, NOTHING_TAKEN } from '../receipts/receipt-payer';
import { LAST_DAY } from '../receipts/receive-form';
import { BOUNCE_REASONS } from './cheque-contract';
import { chequeBody, chequeSchema, startChequeSchema } from './cheque-form';
import { CHEQUES_API } from './cheque-query';
import { chequePath, recordChequePath } from './cheque-rules';

const startInput = z
  .object({ idempotencyKey: z.uuid(), values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(startChequeSchema)(input, context),
  }));

/** Goes on to the cheque itself, with the member's name on the page. Nothing is recorded yet. */
export async function startCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(startInput, formData, async ({ values }) => {
    const id = await findMember(values.memberNumber);
    if (id !== null) redirect(recordChequePath(id));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const TRANSIT: Explained = [
  'payments.transit_not_mapped',
  'The two accounts of this cheque don’t share the account money passes through on its way to the bank, so nothing was recorded. Ask whoever keeps the accounts to check their mapping sets.',
];

const recordInput = z
  .object({
    idempotencyKey: z.uuid(),
    memberId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  // The platform knows today's business date; the form already compared with it.
  .transform((input, context) => ({
    ...input,
    values: formValues(chequeSchema(input.currencyCode, LAST_DAY))(input, context),
  }));

/** Records a member's cheque, whose money pays nothing until the bank has it, and opens it. */
export async function recordCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(recordInput, formData, async ({ memberId, values, idempotencyKey }) => {
        const { id } = z
          .object({ id: uuidSchema })
          .parse(await apiPost(CHEQUES_API, chequeBody(memberId, values), idempotencyKey));
        redirect(chequePath(id));
      }),
      [
        [
          'payments.receipt_reference_conflict',
          `This member’s cheque was recorded already, with another amount, date or account. ${NOTHING_TAKEN} Look for it under Cheques received.`,
          { chequeNumber: 'Recorded for this member already.' },
        ],
        [
          'payments.cheque_number_invalid',
          'Check the number of the cheque and the code of the bank.',
          { chequeNumber: 'Use 1 to 20 letters and digits.' },
        ],
        [
          'payments.cheque_date_invalid',
          'Check the date on the cheque.',
          { chequeDate: "This can't be after today's business date." },
        ],
        [
          'payments.cheque_drawer_invalid',
          'Check who drew the cheque.',
          { drawer: 'Keep this to 200 plain characters.' },
        ],
        [
          'payments.cheque_account_invalid',
          `Cheques aren't paid into this account. ${NOTHING_TAKEN}`,
          { accounts: 'Choose another bank account.' },
        ],
        [
          'payments.settlement_account_not_approved',
          `This account is no longer in use. ${NOTHING_TAKEN}`,
          { accounts: 'No longer in use.' },
        ],
        [
          'idempotency_key_reused',
          'Your first try was recorded, without what you changed since. Look for it under Cheques received before you record it again.',
        ],
        TRANSIT,
        ...ANY_MONEY,
      ],
    ),
    'the cheque',
  );
}

const SETTLED: Explained = [
  'payments.cheque_state_invalid',
  'This cheque cleared or bounced already. Reload the page.',
];
const actInput = z.object({ idempotencyKey: z.uuid(), chequeId: uuidSchema });

/** Says that the bank has the money, which then pays what the member owes. */
export async function clearCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(actInput, formData, ({ chequeId, idempotencyKey }) =>
        apiPost(`${CHEQUES_API}/${chequeId}/clear`, {}, idempotencyKey),
      ),
      [SETTLED, TRANSIT],
    ),
    'the money',
  );
}

const bounceInput = actInput.extend({
  bounceReason: z.enum(BOUNCE_REASONS, { error: 'Choose why it bounced.' }),
});

/** Says that the bank did not honour it. What was booked when it came in is undone. */
export async function bounceCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  // The ledger's own refusal is explained last, or it would read as a mistake in the accounts.
  return explainAll(
    explainPosting(
      await runServerAction(bounceInput, formData, ({ chequeId, bounceReason, idempotencyKey }) =>
        apiPost(`${CHEQUES_API}/${chequeId}/bounce`, { reason: bounceReason }, idempotencyKey),
      ),
      'this',
    ),
    [
      SETTLED,
      [
        'accounting.journal_self_reversal',
        'You recorded this cheque, so someone else must say that it bounced.',
      ],
    ],
  );
}
