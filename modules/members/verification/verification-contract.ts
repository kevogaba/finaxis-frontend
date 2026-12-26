import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** One check of an identity number (`IdentityVerificationResponse`). It never holds the number. */
const identityCheckSchema = z
  .object({
    id: uuidSchema,
    source: z.string(),
    outcome: z.string(),
    document_seen: z.string().nullable(),
    external_reference: z.string().nullable(),
    fallback_reason: z.string().nullable(),
    verified_by: uuidSchema,
    verified_at: instantSchema,
  })
  .transform((check) => ({
    id: check.id,
    source: check.source,
    outcome: check.outcome,
    documentSeen: check.document_seen,
    externalReference: check.external_reference,
    fallbackReason: check.fallback_reason,
    verifiedBy: check.verified_by,
    verifiedAt: check.verified_at,
  }));

export type IdentityCheck = z.output<typeof identityCheckSchema>;

export const identityChecksSchema = pageSchema(identityCheckSchema);
