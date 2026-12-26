import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The institution's share products (`/api/v1/tenant/share-products`) and the versions of their terms
 * (`/api/v1/tenant/share-product-versions`), platform #553, ADR 0064 S3 and S11. A product carries no
 * terms of its own. Money is a decimal string in the product's currency, never a number.
 */

export const SHARE_CLASSES = ['COMPULSORY', 'VOLUNTARY'] as const;
export type ShareClass = (typeof SHARE_CLASSES)[number];

export const shareProductSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    share_class: z.enum(SHARE_CLASSES),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
  })
  .transform((product) => ({
    id: product.id,
    code: product.code,
    name: product.name,
    shareClass: product.share_class,
    currencyCode: product.currency_code,
  }));

export type ShareProduct = z.output<typeof shareProductSchema>;

export const shareProductPageSchema = pageSchema(shareProductSchema);

export const shareTermsSchema = z
  .object({
    id: uuidSchema,
    share_product_id: uuidSchema,
    version_number: z.number().int(),
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED']),
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
    currency_code: z.string(),
    par_value: z.string(),
    minimum_paid: z.string(),
    transferable: z.boolean(),
    seizable_on_default: z.boolean(),
    mapping_set_id: uuidSchema,
    regulator_approval_reference: z.string().nullable(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((terms) => ({
    id: terms.id,
    productId: terms.share_product_id,
    versionNumber: terms.version_number,
    status: terms.status,
    effectiveFrom: terms.effective_from,
    effectiveTo: terms.effective_to,
    currencyCode: terms.currency_code,
    parValue: terms.par_value,
    minimumPaid: terms.minimum_paid,
    transferable: terms.transferable,
    seizableOnDefault: terms.seizable_on_default,
    mappingSetId: terms.mapping_set_id,
    regulatorApprovalReference: terms.regulator_approval_reference,
    proposedBy: terms.proposed_by,
    proposedAt: terms.proposed_at,
    decidedBy: terms.decided_by,
    decidedAt: terms.decided_at,
    decisionReason: terms.decision_reason,
  }));

/** One version of a product's terms. */
export type ShareTerms = z.output<typeof shareTermsSchema>;

export const shareTermsPageSchema = pageSchema(shareTermsSchema);
