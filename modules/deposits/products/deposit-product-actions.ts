'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { FAMILIES, familyInfo } from '../families';
import { PRODUCT_TYPES } from './deposit-product-contract';
import { productPath, rulesPath } from './deposit-product-rules';
import { productFormSchema, rulesBody, rulesFormSchema } from './deposit-product-schemas';

const KEY_REUSED: Explained = [
  'idempotency_key_reused',
  'Your first try was saved, without what you changed since. Look for it under Products.',
];

const PRODUCT_EXPLAINED: readonly Explained[] = [
  [
    'deposits.product_code_taken',
    'Another savings or member deposit product has this code.',
    { code: 'Another product has this code. Savings and member deposits share their codes.' },
  ],
  [
    'deposits.product_invalid',
    'The name or the code has a character that is not allowed. Type it again without copying it.',
  ],
  KEY_REUSED,
];

const ASK_PACK =
  'Ask your platform administrator to add it to the regulatory pack, then try again.';

/** What the platform checks when rules are proposed, and again when they are approved. */
const RULES_EXPLAINED: readonly Explained[] = [
  [
    'deposits.effective_from_past',
    'The start date is before the business date.',
    { effectiveFrom: 'Choose the business date or a later day.' },
  ],
  [
    'deposits.effective_from_too_far',
    'The start date is more than a year after the business date.',
    { effectiveFrom: 'Choose a day within a year of the business date.' },
  ],
  [
    'deposits.starts_before_predecessor',
    'The approved rules start on this day or later.',
    { effectiveFrom: 'Choose a day after the approved rules start.' },
  ],
  ['deposits.terms_invalid', "Two of these rules don't go together. Check each step again."],
  [
    'deposits.product_type_not_allowed',
    "The law your institution is under doesn't let it offer this kind of savings.",
  ],
  [
    'deposits.receipts_required',
    'Members can save only once every payment goes through a receipt. Turn that on in Settings, under Payments.',
  ],
  [
    'deposits.control_account_wrong',
    "The mapping set doesn't use the account kept for this money.",
    {
      mappingSetId:
        'Choose a set that uses the control account for member deposits, or for savings.',
    },
  ],
  [
    'deposits.version_pending_exists',
    'Other rules for this product are waiting for approval. They must be decided or withdrawn first.',
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'accounting.mapping_role_missing',
    'The mapping set has no account for something this product posts, such as deposits, interest or a charge.',
    { mappingSetId: 'Choose a set with an account for every posting of this product.' },
  ],
  [
    'accounting.mapping_set_not_approved',
    'The mapping set is no longer approved.',
    { mappingSetId: 'Choose an approved set.' },
  ],
  [
    'accounting.mapping_set_not_found',
    'The mapping set no longer exists.',
    { mappingSetId: 'Choose another set.' },
  ],
  [
    'accounting.posting_rule_not_found',
    'Accounting has no approved posting rule for something this product posts on the start date. Set the rules up first.',
  ],
  [
    'accounting.posting_rule_ambiguous',
    'Accounting has two posting rules for the same deposit posting. One must be retired first.',
  ],
  [
    'regulatory.binding_missing',
    'The institution has no regulatory pack on the start date. Ask your platform administrator.',
  ],
  [
    'regulatory.pack_version_missing',
    `The regulatory pack has no version for the start date. ${ASK_PACK}`,
  ],
  [
    'regulatory.parameter_missing',
    `The regulatory pack doesn't say yet which kinds of savings the law allows. ${ASK_PACK}`,
  ],
];

const ACT_EXPLAINED: readonly Explained[] = [
  // Nothing on this dialog can correct a field, so the messages say what is wrong with the rules.
  ...RULES_EXPLAINED.map(([code, message]): Explained => [code, message]),
  ['deposits.version_not_pending', 'These rules were already decided. Reload the page.'],
  ['deposits.version_self_decision', 'You proposed these rules, so someone else must decide them.'],
  ['deposits.version_not_proposer', 'Only the person who proposed these rules can withdraw them.'],
];

const familyField = z.enum(FAMILIES);
const created = z.object({ id: uuidSchema });

const productInput = z
  .object({ idempotencyKey: z.uuid(), family: familyField, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(productFormSchema(input.family))(input, context),
  }));

/** Creates a product, which nobody can hold until its rules are approved. Its record opens. */
export async function createDepositProduct(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(productInput, formData, async ({ family, values, idempotencyKey }) => {
      const { code, name, productType } = values;
      const product = created.parse(
        await apiPost(
          familyInfo(family).productsApi,
          { code, name, ...(family === 'savings' ? { product_type: productType } : {}) },
          idempotencyKey,
        ),
      );
      redirect(productPath(family, product.id));
    }),
    PRODUCT_EXPLAINED,
  );
}

const rulesInput = z
  .object({
    idempotencyKey: z.uuid(),
    family: familyField,
    productId: uuidSchema,
    productType: z.enum(PRODUCT_TYPES),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(rulesFormSchema(input.productType, input.currencyCode))(input, context),
  }));

/** Proposes a product's whole rules. The new version's record opens. */
export async function proposeProductRules(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rulesInput, formData, async (input) => {
      const { family, productId } = input;
      const proposed = created.parse(
        await apiPost(
          `${familyInfo(family).productsApi}/${productId}/versions`,
          rulesBody(input.values, input.productType, input.currencyCode),
          input.idempotencyKey,
        ),
      );
      redirect(rulesPath(family, productId, proposed.id));
    }),
    [...RULES_EXPLAINED, KEY_REUSED],
  );
}

const actInput = z.object({
  idempotencyKey: z.uuid(),
  family: familyField,
  versionId: uuidSchema,
});

const act = async (verb: 'approve' | 'withdraw', formData: FormData): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, ({ family, versionId, idempotencyKey }) =>
      apiPost(`${familyInfo(family).versionsApi}/${versionId}/${verb}`, {}, idempotencyKey),
    ),
    ACT_EXPLAINED,
  );

export async function approveProductRules(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawProductRules(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectProductRules(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, ({ family, versionId, reason, idempotencyKey }) =>
      apiPost(`${familyInfo(family).versionsApi}/${versionId}/reject`, { reason }, idempotencyKey),
    ),
    ACT_EXPLAINED,
  );
}
