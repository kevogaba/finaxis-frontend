import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';

/** A member's current documents (platform #781): what they are, never a file name. */
const documentSchema = z
  .object({
    id: uuidSchema,
    document_type: z.string(),
    payment_reference: z.string().nullable(),
    /** Whether one is recorded and this reader may not see it. */
    payment_reference_withheld: z.boolean().default(false),
    expires_on: z.string().nullable(),
    uploaded_at: z.string(),
    uploaded_by: uuidSchema.nullish(),
    content_type: z.string().nullish(),
    size_bytes: z.number().int().nullish(),
    /** Whether this reader may open the file now; absent where the platform doesn't say. */
    may_open: z.boolean().optional(),
  })
  .transform((document) => ({
    id: document.id,
    type: document.document_type,
    paymentReference: document.payment_reference,
    referenceWithheld: document.payment_reference_withheld,
    expiresOn: document.expires_on,
    uploadedAt: document.uploaded_at,
    uploadedBy: document.uploaded_by ?? null,
    contentType: document.content_type ?? null,
    sizeBytes: document.size_bytes ?? null,
    mayOpen: document.may_open,
  }));

export type MemberDocument = z.output<typeof documentSchema>;

export const memberDocumentsSchema = z
  .object({ row_version: z.number().int(), documents: z.array(documentSchema) })
  .transform(({ row_version: rowVersion, documents }) => ({ rowVersion, documents }));
