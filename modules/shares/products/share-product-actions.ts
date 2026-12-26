'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  explainAll,
  formValues,
  startInput,
  type Explained,
} from '@/modules/members/applications/draft-input';
import { productPath, termsPath } from './share-product-rules';
import { productFormSchema, termsBody, termsFormSchema } from './share-product-schemas';

const PRODUCTS = '/api/v1/tenant/share-products';
const VERSIONS = '/api/v1/tenant/share-product-versions';

const KEY_REUSED: Explained = [
  'idempotency_key_reused',
  'Your first try was saved, without what you changed since. Look for it under Products.',
];

const PRODUCT_EXPLAINED: readonly Explained[] = [
  [
    'shares.product_code_taken',
    'Another share product has this code.',
    { code: 'Another share product has this code.' },
  ],
  [
    'shares.product_invalid',
    'The name or the code has a character that is not allowed. Type it again without copying it.',
  ],
  KEY_REUSED,
];

const ASK_PACK =
  'Ask your platform administrator to add it to the regulatory pack, then try again.';

/** What the platform checks when terms are proposed, and again when they are approved. A refusal
 * names the field only where the form that sent it has one. */
const TERMS_EXPLAINED: readonly Explained[] = [
  [
    'shares.effective_from_past',
    'The start date is before the business date.',
    { effectiveFrom: 'Choose the business date or a later day.' },
  ],
  [
    'shares.effective_from_too_far',
    'The start date is more than a year after the business date.',
    { effectiveFrom: 'Choose a day within a year of the business date.' },
  ],
  [
    'shares.starts_before_predecessor',
    'The approved terms start on this day or later.',
    { effectiveFrom: 'Choose a day after the approved terms start.' },
  ],
  [
    'shares.terms_invalid',
    'The price must be more than zero, and both amounts must fit the currency.',
  ],
  [
    'shares.minimum_below_bylaws',
    'The least a member holds is below the minimum share capital in your by-laws.',
    { minimumPaid: 'Enter at least the minimum share capital in your by-laws.' },
  ],
  [
    'shares.seizure_not_allowed',
    "The law doesn't let compulsory shares be taken for an unpaid loan.",
    { seizableOnDefault: 'Choose No for compulsory shares.' },
  ],
  [
    'shares.approval_reference_required',
    "A higher price or minimum needs the regulator's approval.",
    { regulatorApprovalReference: "Enter the reference of the regulator's approval." },
  ],
  [
    'shares.version_pending_exists',
    'Other terms for this product are waiting for approval. They must be decided or withdrawn first.',
  ],
  [
    'shares.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'accounting.mapping_role_missing',
    'The mapping set has no account for something these shares post, such as share capital or cash.',
    { mappingSetId: 'Choose a set with an account for every share posting.' },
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
    'Accounting has no approved posting rule for share payments, transfers or loan offsets on the start date. Set the rules up first.',
  ],
  [
    'accounting.posting_rule_ambiguous',
    'Accounting has two posting rules for the same share posting. One must be retired first.',
  ],
  [
    'member.bylaw_version_missing',
    'No by-laws are in force on the start date. Compulsory shares take their minimum from the by-laws, so approve them first.',
  ],
  [
    'member.bylaw_parameter_missing',
    "Your by-laws don't state a minimum share capital. Compulsory shares need one, so add it to the by-laws first.",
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
    `The regulatory pack doesn't say yet what the law allows for one of these terms. ${ASK_PACK}`,
  ],
];

const ACT_EXPLAINED: readonly Explained[] = [
  // Nothing on this dialog can correct a field, so the messages say what is wrong with the terms.
  ...TERMS_EXPLAINED.map(([code, message]): Explained => [code, message]),
  ['shares.version_not_pending', 'These terms were already decided. Reload the page.'],
  ['shares.version_self_decision', 'You proposed these terms, so someone else must decide them.'],
  ['shares.version_not_proposer', 'Only the person who proposed these terms can withdraw them.'],
];

/** Creates a product, which nobody can hold until its terms are approved. Its record opens. */
export async function createShareProduct(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(startInput(productFormSchema), formData, async ({ values, ...input }) => {
      const created = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            PRODUCTS,
            { code: values.code, name: values.name, share_class: values.shareClass },
            input.idempotencyKey,
          ),
        );
      redirect(productPath(created.id));
    }),
    PRODUCT_EXPLAINED,
  );
}

const termsInput = z
  .object({
    idempotencyKey: z.uuid(),
    productId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(termsFormSchema(input.currencyCode))(input, context),
  }));

/** Proposes a product's whole terms. The new version's record opens. */
export async function proposeShareTerms(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(termsInput, formData, async (input) => {
      const proposed = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            `${PRODUCTS}/${input.productId}/versions`,
            termsBody(input.values),
            input.idempotencyKey,
          ),
        );
      redirect(termsPath(input.productId, proposed.id));
    }),
    [...TERMS_EXPLAINED, KEY_REUSED],
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), versionId: uuidSchema });

const act = async (verb: 'approve' | 'withdraw', formData: FormData): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${VERSIONS}/${input.versionId}/${verb}`, {}, input.idempotencyKey),
    ),
    ACT_EXPLAINED,
  );

export async function approveShareTerms(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawShareTerms(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectShareTerms(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${VERSIONS}/${input.versionId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );
}
