import { z } from 'zod';

/** What the forms for paying cash ask, read by them and by their Server Actions. */

export const payeeSchema = z.object({
  memberNumber: z
    .string()
    .trim()
    .min(1, { error: "Enter the member's number.", abort: true })
    .max(100, 'Keep this to 100 characters.'),
});
export type PayeeValues = z.output<typeof payeeSchema>;

const IDENTITIES = ['NATIONAL_ID', 'PASSPORT', 'OTHER'] as const;
export const IDENTITY_OPTIONS = [
  { value: 'NATIONAL_ID', label: 'National ID' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'OTHER', label: 'Another document' },
] as const;

/** A reminder to the teller alone: the platform keeps nothing of it, so the page says that. */
export const payCashSchema = z.object({
  identity: z.string().refine((value) => IDENTITIES.some((one) => one === value), {
    error: 'See a document that shows who they are first.',
  }),
});
export type PayCashValues = z.output<typeof payCashSchema>;
