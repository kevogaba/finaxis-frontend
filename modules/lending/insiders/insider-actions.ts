'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, startInput, type Explained } from '@/modules/members/applications/draft-input';
import { findMember, NO_SUCH_MEMBER } from '@/modules/payments/receipts/receipt-payer';
import { decide, decisionExplained } from '../lending-acts';
import { insiderPath } from './insider-rules';
import { insiderBody, insiderFormSchema } from './insider-schemas';
import { INSIDERS_API } from './insider-service';

/** What the platform checks when an entry is proposed, and again when it is approved. */
const INSIDER_EXPLAINED: readonly Explained[] = [
  [
    'lending.member_not_found',
    'One of these people is not a member now, so they can’t be on the register.',
  ],
  [
    'lending.insider_exists',
    'This member is on the register for the same reason already, or waits to be. Look for them under Insiders.',
  ],
  [
    'lending.login_taken',
    'This staff login belongs to another member on the register.',
    { userId: 'Choose the login this member signs in with.' },
  ],
  [
    'lending.login_not_staff',
    'This login is not one of the institution’s staff now.',
    { userId: 'Choose somebody who works here now.' },
  ],
  [
    'lending.effective_from_too_far',
    'The date is more than a year after the business date.',
    { effectiveFrom: 'Choose a day within a year of the business date.' },
  ],
  [
    'lending.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
];

const NO_SUCH_RELATED: ActionResult = {
  ok: false,
  formError: 'Check the highlighted field and try again.',
  code: null,
  requestId: null,
  fieldErrors: { relatedNumber: 'No member you can view has this number.' },
};

/** Proposes an entry of the register, and opens it. */
export async function proposeInsider(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search: { refused: ActionResult | null } = { refused: null };
  const result = await runServerAction(
    startInput(insiderFormSchema),
    formData,
    async ({ values, idempotencyKey }) => {
      const [memberId, relatedToId] = await Promise.all([
        findMember(values.memberNumber),
        values.capacity === 'RELATED' ? findMember(values.relatedNumber) : null,
      ]);
      if (memberId === null) {
        search.refused = NO_SUCH_MEMBER;
        return;
      }
      if (values.capacity === 'RELATED' && relatedToId === null) {
        search.refused = NO_SUCH_RELATED;
        return;
      }
      const { id } = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(INSIDERS_API, insiderBody(values, memberId, relatedToId), idempotencyKey),
        );
      redirect(insiderPath(id));
    },
  );
  return (
    search.refused ??
    explainAll(result, [
      ...INSIDER_EXPLAINED,
      [
        'lending.insider_relation_invalid',
        'Check who this person is related to.',
        { relatedNumber: 'Enter another member, who is an insider.' },
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Insiders.',
      ],
    ])
  );
}

const DECISION_EXPLAINED: readonly Explained[] = [
  // Nothing on these dialogs can correct a field, so the messages say what is wrong with the entry.
  ...INSIDER_EXPLAINED.map(([code, message]): Explained => [code, message]),
  ...decisionExplained('this entry'),
];

export async function approveInsider(_previous: ActionResult | null, formData: FormData) {
  return decide(INSIDERS_API, 'approve', formData, DECISION_EXPLAINED);
}

export async function rejectInsider(_previous: ActionResult | null, formData: FormData) {
  return decide(INSIDERS_API, 'reject', formData, DECISION_EXPLAINED);
}

export async function withdrawInsider(_previous: ActionResult | null, formData: FormData) {
  return decide(INSIDERS_API, 'withdraw', formData, DECISION_EXPLAINED);
}

const END_EXPLAINED: readonly Explained[] = [
  ['lending.insider_not_current', 'This entry has an end already. Reload the page.'],
  ['lending.insider_end_not_asked', 'No end waits for this entry any more. Reload the page.'],
  ['lending.self_decision', 'You asked for this end, so someone else must approve it.'],
];

const endInput = z.object({
  idempotencyKey: z.uuid(),
  id: uuidSchema,
  endsOn: z.iso.date('Choose the last day.'),
});

/** Asks that an entry stops counting after a day. It goes on counting until a second person agrees. */
export async function setInsiderEnd(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const range =
    'Choose the business date or a later day, within a year, and not before the entry starts.';
  return explainAll(
    await runServerAction(endInput, formData, ({ id, endsOn, idempotencyKey }) =>
      apiPost(`${INSIDERS_API}/${id}/end`, { ends_on: toWireDate(endsOn) }, idempotencyKey),
    ),
    [
      ...END_EXPLAINED,
      ['lending.insider_end_invalid', 'This last day can’t be used.', { endsOn: range }],
      ['lending.effective_from_too_far', 'This last day can’t be used.', { endsOn: range }],
    ],
  );
}

export async function approveInsiderEnd(_previous: ActionResult | null, formData: FormData) {
  return decide(INSIDERS_API, 'end/approve', formData, END_EXPLAINED);
}

export async function cancelInsiderEnd(_previous: ActionResult | null, formData: FormData) {
  return decide(INSIDERS_API, 'end/cancel', formData, END_EXPLAINED);
}
