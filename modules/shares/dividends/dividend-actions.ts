'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPostFile, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { DOCUMENTS_EXPLAINED } from '@/modules/members/applications/documents-explained';
import { documentFile } from '@/modules/members/applications/documents-schema';
import {
  explainAll,
  formValues,
  startInput,
  type Explained,
} from '@/modules/members/applications/draft-input';
import { dividendPath } from './dividend-rules';
import { declareFormSchema, filledRates, ratesFormSchema, REFERENCE_MAX } from './dividend-schemas';

const DIVIDENDS = '/api/v1/dividend-declarations';
const RELOAD = 'Reload the page to see where it is now.';
const ASK_PACK = 'Ask your platform administrator to add it to the regulatory pack.';

const EXPLAINED: readonly Explained[] = [
  ['shares.dividend_not_draft', `This dividend is no longer a draft. ${RELOAD}`],
  ['shares.dividend_not_pending', `This dividend isn't waiting for approval any more. ${RELOAD}`],
  ['shares.dividend_not_posted', `This dividend isn't posted. ${RELOAD}`],
  ['shares.dividend_not_submitter', 'Only the person who submitted this dividend can withdraw it.'],
  [
    'shares.dividend_self_decision',
    'You prepared, submitted or approved this dividend, so someone else must do this.',
  ],
  [
    'shares.dividend_not_computed',
    `The figures aren't worked out yet, or no account earns anything. ${RELOAD}`,
  ],
  [
    'shares.dividend_terms_changed',
    'The by-laws on dividends changed after this was prepared. Work the figures out again.',
  ],
  [
    'shares.dividend_exceeds_appropriation',
    'The dividend comes to more than was set aside for it. Lower the rates.',
  ],
  [
    'shares.dividend_capital_evidence_missing',
    'Attach the proof that the society has enough capital first.',
  ],
  [
    'shares.dividend_regulator_approval_required',
    "The law asks for the regulator's approval of a dividend.",
    { regulatorReference: "Enter the reference of the regulator's approval." },
  ],
  [
    'shares.dividend_regulator_reference_invalid',
    "The regulator's reference wasn't accepted.",
    { regulatorReference: 'Type it again without copying it.' },
  ],
  [
    'shares.dividend_not_appropriated',
    'The surplus this dividend comes from is no longer set aside for one.',
  ],
  [
    'shares.dividend_basis_not_allowed',
    "Your by-laws work dividends out in a way the law doesn't allow. The by-laws must change first.",
  ],
  [
    'shares.dividend_reserve_not_mapped',
    "The surplus was set aside in another account than the share product's mapping set names. Ask your accountant.",
  ],
  [
    'shares.dividend_payable_not_mapped',
    "A share product's mapping set has no account for dividends owed to members. Ask your accountant.",
  ],
  [
    'shares.dividend_product_not_in_force',
    'A share product with a rate has no approved terms in force.',
  ],
  ['shares.dividend_nothing_to_pay', `Nothing is owed on this dividend any more. ${RELOAD}`],
  [
    'shares.dividend_not_reversible',
    'A member was already paid from this dividend, so it can no longer be reversed.',
  ],
  [
    'regulatory.parameter_missing',
    `The regulatory pack doesn't state everything a dividend needs, such as the tax on it. ${ASK_PACK}`,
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
    'member.bylaw_parameter_missing',
    "Your by-laws don't say who earns a dividend or how it is worked out. Add that to the by-laws first.",
  ],
  ['member.bylaw_version_missing', 'No by-laws are in force, so approve them first.'],
  [
    'accounting.posting_rule_not_found',
    'Accounting has no approved posting rule for dividends. Set the rules up first.',
  ],
  ['accounting.period_closed', 'The accounting period for today is closed. Ask your accountant.'],
];

const RATES_EXPLAINED: readonly Explained[] = [
  [
    'shares.dividend_rates_invalid',
    'Enter each rate as a percentage from 0 to 100, with at most 4 decimals.',
  ],
  ['shares.dividend_product_unknown', 'A share product on this page no longer exists. Reload it.'],
];

const DECLARE_EXPLAINED: readonly Explained[] = [
  ...EXPLAINED,
  ...RATES_EXPLAINED,
  [
    'shares.dividend_not_appropriated',
    'This surplus has no amount set aside for a dividend.',
    { appropriationId: 'Choose another surplus.' },
  ],
  [
    'shares.dividend_already_declared',
    'This surplus already has a dividend.',
    { appropriationId: 'It already has a dividend. Open that one, or choose another surplus.' },
  ],
  [
    'shares.dividend_year_incomplete',
    'The share accounts were opened after this year started, so its dividend can’t be worked out over the year.',
    { appropriationId: 'Choose a later year.' },
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Look for it under Dividends.',
  ],
];

const wireRates = (rates: Readonly<Record<string, string>>) =>
  filledRates(rates).map(({ productId, ratePercent }) => ({
    share_product_id: productId,
    rate_percent: ratePercent,
  }));

/** Declares a dividend as a draft. Its record opens while the figures are worked out. */
export async function declareDividend(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(declareFormSchema), formData, async (input) => {
      const { id } = z.object({ id: uuidSchema }).parse(
        await apiPost(
          DIVIDENDS,
          {
            appropriation_id: input.values.appropriationId,
            rates: wireRates(input.values.rates),
          },
          input.idempotencyKey,
        ),
      );
      redirect(dividendPath(id));
    }),
    DECLARE_EXPLAINED,
  );
}

const ratesInput = z
  .object({ idempotencyKey: z.uuid(), dividendId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(ratesFormSchema)(input, context),
  }));

/** Replaces a draft's rates, and starts working its figures out again. */
export async function changeDividendRates(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(ratesInput, formData, async (input) => {
      await apiPut(
        `${DIVIDENDS}/${input.dividendId}/rates`,
        { rates: wireRates(input.values.rates) },
        input.idempotencyKey,
      );
      refresh();
      redirect(dividendPath(input.dividendId));
    }),
    [...EXPLAINED, ...RATES_EXPLAINED],
  );
}

const evidenceInput = z.object({
  idempotencyKey: z.uuid(),
  dividendId: uuidSchema,
  file: documentFile,
});

/** Attaches the proof of capital in place of an earlier one, which the platform destroys. */
export async function attachCapitalEvidence(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(evidenceInput, formData, async (input) => {
    await apiPostFile(
      `${DIVIDENDS}/${input.dividendId}/capital-evidence`,
      input.file,
      input.idempotencyKey,
    );
    refresh();
    redirect(dividendPath(input.dividendId));
  });
  return explainAll(explainAll(result, DOCUMENTS_EXPLAINED), EXPLAINED);
}

const actInput = z.object({ idempotencyKey: z.uuid(), dividendId: uuidSchema });

const act = async (
  verb: 'compute' | 'cancel' | 'withdraw' | 'approve' | 'pay-out',
  formData: FormData,
): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${DIVIDENDS}/${input.dividendId}/${verb}`, {}, input.idempotencyKey),
    ),
    EXPLAINED,
  );

export async function computeDividend(_previous: ActionResult | null, formData: FormData) {
  return act('compute', formData);
}
export async function cancelDividend(_previous: ActionResult | null, formData: FormData) {
  return act('cancel', formData);
}
export async function withdrawDividend(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}
export async function approveDividend(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}
export async function payOutDividend(_previous: ActionResult | null, formData: FormData) {
  return act('pay-out', formData);
}

const submitInput = actInput.extend({
  regulatorReference: z
    .string()
    .trim()
    .max(REFERENCE_MAX, `Use ${String(REFERENCE_MAX)} characters or fewer.`)
    .transform((value) => (value === '' ? null : value)),
});

export async function submitDividend(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(submitInput, formData, (input) =>
      apiPost(
        `${DIVIDENDS}/${input.dividendId}/submit`,
        { regulator_approval_reference: input.regulatorReference },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}

const reasonInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const actWithReason = async (
  verb: 'return' | 'reverse',
  formData: FormData,
): Promise<ActionResult> =>
  explainAll(
    await runServerAction(reasonInput, formData, (input) =>
      apiPost(
        `${DIVIDENDS}/${input.dividendId}/${verb}`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );

export async function returnDividend(_previous: ActionResult | null, formData: FormData) {
  return actWithReason('return', formData);
}
export async function reverseDividend(_previous: ActionResult | null, formData: FormData) {
  return actWithReason('reverse', formData);
}
