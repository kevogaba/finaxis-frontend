import { z } from 'zod';
import { documentFile, documentUploadSchema } from '../applications/documents-schema';

/** What goes with a file of a change, which travels beside it. `replaces` is a document's id or ''. */
export const changeFileSchema = documentUploadSchema.extend({
  documentType: z.string().regex(/^[A-Z_]+$/, 'Choose what it is.'),
  replaces: z.union([z.literal(''), z.uuid()]),
});

export const changeFileFormSchema = changeFileSchema.extend({ file: documentFile });
export type ChangeFileValues = z.input<typeof changeFileFormSchema>;
