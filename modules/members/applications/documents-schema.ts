import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
import { refuse } from '@/lib/refuse';
import type { MemberDocument } from '../record/documents-contract';
import { DOCUMENT_TYPES, documentExpires } from '../record/documents-rules';
import { dateProblem, isoOf, present } from './application-schemas';

/** What the platform takes, and next.config.ts leaves room for on its way there. */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

const NO_FILE = 'Choose a file.';

/** What is wrong with a file before it is sent, or `null`. */
export function fileProblem(file: File | null): string | null {
  if (file === null) return NO_FILE;
  if (file.size === 0) return 'This file is empty. Choose another.';
  if (!DOCUMENT_FILE_TYPES.some((type) => type === file.type)) {
    return 'Choose a JPEG, PNG or PDF file.';
  }
  return file.size > MAX_DOCUMENT_BYTES
    ? 'This file is larger than 5 MB. Choose a smaller one.'
    : null;
}

export const documentFile = z
  .custom<File | null>((value) => value === null || value instanceof File)
  .superRefine((file, context) => {
    const problem = fileProblem(file);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  })
  // `null` is refused above.
  .transform((file, context) => file ?? refuse(context, { message: NO_FILE }));

const expiresOn = z.string().superRefine((value, context) => {
  const problem = value === '' ? null : dateProblem(value);
  if (problem) context.addIssue({ code: 'custom', message: problem });
});

/** What goes with the file, which travels beside it. */
export const documentUploadSchema = z.object({
  documentType: z
    .string()
    .refine((type) => DOCUMENT_TYPES.some((known) => known === type), 'Choose what it is.'),
  expiresOn,
});

export const documentFormSchema = documentUploadSchema.extend({ file: documentFile });
export type DocumentFormValues = z.input<typeof documentFormSchema>;

/** The upload's path under the member. The date of a type that has none is left out: the form can
 * hold one typed before the type was changed. */
export function uploadPath(
  { documentType, expiresOn: until }: z.output<typeof documentUploadSchema>,
  rowVersion: number,
): string {
  const query = new URLSearchParams({ row_version: String(rowVersion) });
  const lastDay = documentExpires(documentType) ? isoToBusinessDate(until) : null;
  if (lastDay !== null) query.set('expires_on', lastDay);
  return `/documents/${documentType}?${query.toString()}`;
}

export const documentDetailsSchema = z.object({
  expiresOn,
  paymentReference: z.string().trim().max(100, 'Use 100 characters or fewer.'),
});
export type DocumentDetailsValues = z.input<typeof documentDetailsSchema>;

export const documentDetails = (document: MemberDocument): DocumentDetailsValues => ({
  expiresOn: isoOf(document.expiresOn),
  paymentReference: document.paymentReference ?? '',
});

/** Both, always: the platform clears the one left out. */
export const documentDetailsWire = (values: z.output<typeof documentDetailsSchema>) =>
  present({
    expires_on: isoToBusinessDate(values.expiresOn),
    payment_reference: values.paymentReference,
  });
