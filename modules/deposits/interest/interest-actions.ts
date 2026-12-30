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
import { explainAll, startInput, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { DECLARATIONS_API } from './interest-query';
import { declarationPath } from './interest-rules';
import { declareInterestSchema, leavingRateSchema } from './interest-schemas';

const RELOAD = 'Reload the page to see where it is now.';
const ASK_PACK = 'Ask your platform administrator to add it to the regulatory pack.';
const PRODUCT_RULES = "the deposit product's posting rules";

const EXPLAINED: readonly Explained[] = [
  ['deposits.interest_not_pending', `This isn't waiting for approval any more. ${RELOAD}`],
  ['deposits.interest_not_posted', `This interest isn't recorded in the books. ${RELOAD}`],
  ['deposits.interest_not_declarer', 'Only the person who declared this can take it back.'],
  [
    'deposits.interest_self_decision',
    'You declared or approved this interest, so someone else must do this.',
  ],
  [
    'deposits.interest_minute_fixed',
    'Members are being paid already, so the minute can no longer change.',
  ],
  ['deposits.interest_minute_required', 'Attach the minute of the general meeting first.'],
  [
    'deposits.interest_nothing_to_pay',
    'Nobody can be paid now. What is still owed is kept until the member asks for it.',
  ],
  [
    'deposits.interest_not_reversible',
    'A member was already paid, so this can no longer be undone.',
  ],
  [
    'deposits.interest_appropriation_exceeded',
    'The interest comes to more than was set aside for it. Take it back and declare a lower rate.',
  ],
  [
    'deposits.interest_appropriation_invalid',
    'The surplus this interest comes from is no longer set aside for it.',
    { appropriationId: 'Choose another surplus.' },
  ],
  [
    'deposits.interest_account_mismatch',
    "The surplus was set aside in another account than the product's account mapping set names. Ask your accountant.",
  ],
  [
    'deposits.interest_year_closed',
    'The books of that year are closed, so they can bear no more interest.',
    { fiscalYearId: 'Choose a year whose books are still open.' },
  ],
  [
    'regulatory.parameter_missing',
    `The regulatory pack doesn't state the tax on interest. ${ASK_PACK}`,
  ],
  [
    'regulatory.pack_version_missing',
    `The regulatory pack has no version in force today. ${ASK_PACK}`,
  ],
  [
    'regulatory.binding_missing',
    'The institution has no regulatory pack yet. Ask your platform administrator.',
  ],
  [
    'member.bylaw_version_missing',
    'No by-laws were in force when the year ended. They say how the interest is worked out.',
  ],
  [
    'member.bylaw_parameter_missing',
    'The by-laws in force when the year ended don’t say how the interest is worked out.',
  ],
];

const DECLARE_EXPLAINED: readonly Explained[] = [
  ...EXPLAINED,
  [
    'deposits.interest_rate_invalid',
    'The rate is not valid.',
    { ratePercent: 'Enter a percentage from 0 to 100, with at most 4 decimals.' },
  ],
  [
    'deposits.interest_already_declared',
    'One for this product waits for a decision or is approved already. Open it from the list first.',
  ],
  [
    'deposits.interest_year_invalid',
    'This year is not the one the surplus is of.',
    { fiscalYearId: 'Choose the year the surplus is of.' },
  ],
  [
    'deposits.interest_year_not_ended',
    'The year is not over yet.',
    { fiscalYearId: 'Choose a year that is over.' },
  ],
  [
    'deposits.interest_year_incomplete',
    'The accounts were brought in during that year, so what members held through it is not known.',
    { fiscalYearId: 'Choose a later year.' },
  ],
  [
    'deposits.interest_appropriation_required',
    'The by-laws of that year pay this interest out of the surplus. Choose the surplus it comes from.',
    { appropriationId: 'Choose the surplus the interest is paid from.' },
  ],
  [
    'deposits.interest_appropriation_not_used',
    "The by-laws of that year make this interest one of the year's costs, so no surplus is named.",
    { appropriationId: 'Choose “Not from a surplus”.' },
  ],
  [
    'deposits.product_unknown',
    'This product no longer exists.',
    { productId: 'Choose another product.' },
  ],
  [
    'deposits.product_not_in_force',
    'This product has no approved rules in force.',
    { productId: 'Choose another product, or have its rules approved first.' },
  ],
  [
    'deposits.effective_from_past',
    'The first day is over already.',
    { effectiveFrom: 'Choose the business date or a later day.' },
  ],
  [
    'deposits.effective_from_too_far',
    'The first day is too far ahead.',
    { effectiveFrom: 'Choose a day within a year from the business date.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Look for it under Yearly interest.',
  ],
];

const posting = (result: ActionResult) =>
  explainPosting(explainAll(result, EXPLAINED), 'this interest', PRODUCT_RULES);

const written = z.object({ id: uuidSchema });

/** Declares a year's rate. Its record opens while every member's share is worked out. */
export async function declareInterest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(declareInterestSchema), formData, async (input) => {
      const { productId, fiscalYearId, ratePercent, appropriationId } = input.values;
      const { id } = written.parse(
        await apiPost(
          DECLARATIONS_API,
          {
            bosa_product_id: productId,
            fiscal_year_id: fiscalYearId,
            rate_percent: ratePercent,
            appropriation_id: appropriationId === '' ? null : appropriationId,
          },
          input.idempotencyKey,
        ),
      );
      redirect(declarationPath(id));
    }),
    DECLARE_EXPLAINED,
  );
}

/** Proposes the rate for members who leave before a year's rate is declared. */
export async function proposeLeavingRate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(leavingRateSchema), formData, async (input) => {
      const { productId, ratePercent, effectiveFrom } = input.values;
      const { id } = written.parse(
        await apiPost(
          `${DECLARATIONS_API}/interim`,
          {
            bosa_product_id: productId,
            rate_percent: ratePercent,
            effective_from: toWireDate(effectiveFrom),
          },
          input.idempotencyKey,
        ),
      );
      redirect(declarationPath(id));
    }),
    DECLARE_EXPLAINED,
  );
}

const minuteInput = z.object({
  idempotencyKey: z.uuid(),
  declarationId: uuidSchema,
  file: documentFile,
});

/** Attaches the minute in place of an earlier one, which the platform destroys. */
export async function attachMinute(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(minuteInput, formData, async (input) => {
    await apiPostFile(
      `${DECLARATIONS_API}/${input.declarationId}/meeting-minute`,
      input.file,
      input.idempotencyKey,
    );
    refresh();
    redirect(declarationPath(input.declarationId));
  });
  return explainAll(explainAll(result, DOCUMENTS_EXPLAINED), EXPLAINED);
}

const actInput = z.object({ idempotencyKey: z.uuid(), declarationId: uuidSchema });

const act = async (
  verb: 'withdraw' | 'approve' | 'pay',
  formData: FormData,
): Promise<ActionResult> =>
  posting(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${DECLARATIONS_API}/${input.declarationId}/${verb}`, {}, input.idempotencyKey),
    ),
  );

export async function withdrawInterest(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}
export async function approveInterest(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}
export async function payInterest(_previous: ActionResult | null, formData: FormData) {
  return act('pay', formData);
}

const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const actWithReason = async (
  verb: 'reject' | 'reverse',
  formData: FormData,
): Promise<ActionResult> =>
  posting(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `${DECLARATIONS_API}/${input.declarationId}/${verb}`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
  );

export async function rejectInterest(_previous: ActionResult | null, formData: FormData) {
  return actWithReason('reject', formData);
}
export async function reverseInterest(_previous: ActionResult | null, formData: FormData) {
  return actWithReason('reverse', formData);
}
