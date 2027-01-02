'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { decide, decisionExplained } from '../lending-acts';
import { LOANS_API } from '../loans/loan-rules';
import { waiverPath, WAIVERS_API } from './waiver-rules';
import { waiverFormSchema } from './waiver-schemas';

const askInput = z
  .object({
    idempotencyKey: z.uuid(),
    loanId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(waiverFormSchema(input.currencyCode))(input, context),
  }));

const NOT_RUNNING: Explained = [
  'lending.loan_not_active',
  'This loan no longer runs, so nothing is left to waive.',
];

/** Asks that a member need not pay part of what they owe, and opens the request. */
export async function askWaiver(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async ({ loanId, values, idempotencyKey }) => {
      const { id } = z
        .object({ id: uuidSchema })
        .parse(await apiPost(`${LOANS_API}/${loanId}/waivers`, values, idempotencyKey));
      redirect(waiverPath(id));
    }),
    [
      NOT_RUNNING,
      [
        'lending.waiver_exceeds_waivable',
        'This is more than can be waived of it now.',
        { amount: 'Enter less. Insurance is part of the fees and can’t be waived.' },
      ],
      [
        'lending.pending_exists',
        'Somebody asked to waive this part already. It must be decided or withdrawn first.',
      ],
      [
        'lending.field_invalid',
        'The amount can’t be used.',
        { amount: 'Enter an amount above zero, in whole cents.' },
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Waivers.',
      ],
    ],
  );
}

const DECISION_EXPLAINED: readonly Explained[] = [
  NOT_RUNNING,
  [
    'lending.waiver_exceeds_waivable',
    'Less can be waived now than was asked for: the member paid since, or part of it is insurance. Reject it, and ask again for less.',
  ],
  [
    'lending.waiver_decider_is_interested',
    'You are the member, sign for them or are related to them, so you can’t approve this.',
  ],
  [
    'lending.waiver_authority_limit',
    'This is above what you may waive, or no limit is set for you. Somebody with a higher limit has to approve it, or an administrator can set yours under Authority limits.',
  ],
  [
    'accounting.context_mismatch',
    'Select the branch of this loan at the top of the page, then approve it.',
  ],
  ...decisionExplained('this waiver'),
];

export async function approveWaiver(_previous: ActionResult | null, formData: FormData) {
  return decide(WAIVERS_API, 'approve', formData, DECISION_EXPLAINED);
}

export async function rejectWaiver(_previous: ActionResult | null, formData: FormData) {
  return decide(WAIVERS_API, 'reject', formData, DECISION_EXPLAINED);
}

export async function withdrawWaiver(_previous: ActionResult | null, formData: FormData) {
  return decide(WAIVERS_API, 'withdraw', formData, DECISION_EXPLAINED);
}
