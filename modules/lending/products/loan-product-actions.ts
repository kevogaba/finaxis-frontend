'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  explainAll,
  formValues,
  refusedEntry,
  type Explained,
} from '@/modules/members/applications/draft-input';
import { productPath, rulesPath } from './loan-product-rules';
import { CHECKS, productFormSchema, rulesBody, rulesFormSchema } from './loan-product-schemas';
import { PRODUCTS_API, VERSIONS_API } from './loan-product-service';

const KEY_REUSED: Explained = [
  'idempotency_key_reused',
  'Your first try was saved, without what you changed since. Look for it under Products.',
];

const PRODUCT_EXPLAINED: readonly Explained[] = [
  [
    'lending.product_code_taken',
    'Another loan product has this code.',
    { code: 'Another loan product has this code.' },
  ],
  [
    'lending.field_invalid',
    'The name or the code has a character that is not allowed. Type it again without copying it.',
  ],
  KEY_REUSED,
];

const ASK_PACK =
  'Ask your platform administrator to add it to the regulatory pack, then try again.';

const LOOSER =
  'A check under Who qualifies is easier than your by-laws allow. Each by-law is written under its check.';

/** What the platform checks when rules are proposed, and again when they are approved. */
const RULES_EXPLAINED: readonly Explained[] = [
  [
    'lending.effective_from_past',
    'The start date is before the business date.',
    { effectiveFrom: 'Choose the business date or a later day.' },
  ],
  [
    'lending.effective_from_too_far',
    'The start date is more than a year after the business date.',
    { effectiveFrom: 'Choose a day within a year of the business date.' },
  ],
  [
    'lending.starts_before_predecessor',
    'The approved rules start on this day or later.',
    { effectiveFrom: 'Choose a day after the approved rules start.' },
  ],
  ['lending.product_terms_invalid', "Two of these rules don't go together. Check each step again."],
  [
    'lending.term_too_long',
    'The law your institution is under allows no loan this long.',
    { instalmentsMax: 'Enter fewer instalments.' },
  ],
  [
    'lending.prepayment_charge_not_allowed',
    'The law your institution is under allows no charge for clearing a loan early.',
    { charges: 'Remove the charge that is paid when a loan is cleared early.' },
  ],
  [
    'lending.security_insufficient',
    'The law your institution is under asks for more security than these rules do.',
    { depositsCover: 'Ask for more of the loan to be covered.' },
  ],
  ['lending.looser_than_bylaw', LOOSER],
  [
    'lending.authority_approval_required',
    'The law your institution is under asks for the regulator to approve a loan product first.',
    { authorityReference: "Enter the reference of the regulator's approval." },
  ],
  [
    'lending.policy_not_in_force',
    'These approval rules are not in force on the start date.',
    { policyId: 'Choose approval rules that are in force on the start date.' },
  ],
  [
    'lending.receipts_required',
    'Loans can be offered only once every payment goes through a receipt. Turn that on in Settings, under Payments.',
  ],
  [
    'lending.control_account_wrong',
    "The mapping set doesn't use the accounts kept for loans and their interest.",
    { mappingSetId: 'Choose a set that uses the control accounts for loans and their interest.' },
  ],
  [
    'lending.pending_exists',
    'Other rules for this product are waiting for approval. They must be decided or withdrawn first.',
  ],
  [
    'lending.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'accounting.mapping_role_missing',
    'The mapping set has no account for something this product posts, such as interest, a penalty or an insurance premium.',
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
    'Accounting has two posting rules for the same loan posting. One must be retired first.',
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
    `The regulatory pack doesn't say yet what the law allows for loans. ${ASK_PACK}`,
  ],
];

const ACT_EXPLAINED: readonly Explained[] = [
  // Nothing on this dialog can correct a field, so the messages say what is wrong with the rules.
  ...RULES_EXPLAINED.map(([code, message]): Explained => [code, message]),
  ['lending.not_pending', 'These rules were already decided. Reload the page.'],
  ['lending.self_decision', 'You proposed these rules, so someone else must decide them.'],
  ['lending.not_proposer', 'Only the person who proposed these rules can withdraw them.'],
];

const created = z.object({ id: uuidSchema });

const productInput = z
  .object({ idempotencyKey: z.uuid(), values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(productFormSchema)(input, context),
  }));

/** Creates a product, which nobody can borrow under until its rules are approved. Its record opens. */
export async function createLoanProduct(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(productInput, formData, async ({ values, idempotencyKey }) => {
      const product = created.parse(await apiPost(PRODUCTS_API, values, idempotencyKey));
      redirect(productPath(product.id));
    }),
    PRODUCT_EXPLAINED,
  );
}

const rulesInput = z
  .object({
    idempotencyKey: z.uuid(),
    productId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(rulesFormSchema(input.currencyCode))(input, context),
  }));

/** Proposes a product's whole rules. The new version's record opens. */
export async function proposeLoanRules(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let asked: ReturnType<typeof rulesBody>['appraisal']['rules'] = [];
  const result = await runServerAction(
    rulesInput,
    formData,
    async ({ productId, values, idempotencyKey }) => {
      const body = rulesBody(values);
      asked = body.appraisal.rules;
      const proposed = created.parse(
        await apiPost(`${PRODUCTS_API}/${productId}/versions`, body, idempotencyKey),
      );
      redirect(rulesPath(productId, proposed.id));
    },
  );
  const explained = explainAll(result, [...RULES_EXPLAINED, KEY_REUSED]);
  const easier = asked[refusedEntry(result, 'appraisal.rules') ?? -1]?.type;
  const field = CHECKS.find(({ type }) => type === easier)?.field;
  return field === undefined
    ? explained
    : explainAll(explained, [
        ['lending.looser_than_bylaw', LOOSER, { [field]: 'Your by-laws are stricter than this.' }],
      ]);
}

const actInput = z.object({ idempotencyKey: z.uuid(), versionId: uuidSchema });

const act = async (verb: 'approve' | 'withdraw', formData: FormData): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, ({ versionId, idempotencyKey }) =>
      apiPost(`${VERSIONS_API}/${versionId}/${verb}`, {}, idempotencyKey),
    ),
    ACT_EXPLAINED,
  );

export async function approveLoanRules(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawLoanRules(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectLoanRules(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, ({ versionId, reason, idempotencyKey }) =>
      apiPost(`${VERSIONS_API}/${versionId}/reject`, { reason }, idempotencyKey),
    ),
    ACT_EXPLAINED,
  );
}
