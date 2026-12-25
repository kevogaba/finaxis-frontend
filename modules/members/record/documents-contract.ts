import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';

/**
 * A member's current documents (platform #781): what they are, never a file name, a size or a type
 * of file, which the platform doesn't tell.
 */
const documentSchema = z
  .object({
    id: uuidSchema,
    document_type: z.string(),
    /** Also `null` for a reader it is withheld from; nothing else says so. */
    payment_reference: z.string().nullable(),
    expires_on: z.string().nullable(),
    uploaded_at: z.string(),
  })
  .transform((document) => ({
    id: document.id,
    type: document.document_type,
    paymentReference: document.payment_reference,
    expiresOn: document.expires_on,
    uploadedAt: document.uploaded_at,
  }));

export type MemberDocument = z.output<typeof documentSchema>;

export const memberDocumentsSchema = z
  .object({ row_version: z.number().int(), documents: z.array(documentSchema) })
  .transform(({ row_version: rowVersion, documents }) => ({ rowVersion, documents }));
