import { z } from 'zod';
import { daysInclusive } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { refuse } from '@/lib/refuse';

/** What the platform takes (its PR 884), and next.config.ts leaves room for on its way there. */
export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DAYS = 366;
export const FILE_HELP = 'At most 10 MB and 150,000 lines.';

/** A file of data, with what to say when there is none and when it is too large. */
export const dataFile = (missing: string, tooLarge: string) =>
  z
    .custom<File | null>((value) => value === null || value === undefined || value instanceof File)
    .superRefine((file, context) => {
      // A form that holds no file yet has `null`, and a request without one `undefined`.
      const problem = !(file as File | null | undefined)
        ? missing
        : file?.size === 0
          ? 'This file is empty. Choose another.'
          : (file?.size ?? 0) > MAX_STATEMENT_BYTES
            ? tooLarge
            : null;
      if (problem) context.addIssue({ code: 'custom', message: problem });
    })
    // Neither is let through above.
    .transform((file, context) => file ?? refuse(context, { message: missing }));

const day = (missing: string) => z.iso.date({ error: missing, abort: true });

export const statementFormSchema = z
  .object({
    accountId: z.string().regex(UUID_PATTERN, 'Choose the account.'),
    from: day('Enter the first day.'),
    to: day('Enter the last day.'),
    file: dataFile(
      'Choose the file of the statement.',
      'This file is larger than 10 MB. Import a shorter period at a time.',
    ),
  })
  .superRefine(({ from, to }, context) => {
    const message =
      from > to
        ? 'This is before the first day.'
        : daysInclusive(from, to) > MAX_DAYS
          ? 'A file covers at most a year.'
          : null;
    if (message) context.addIssue({ code: 'custom', path: ['to'], message });
  });
export type StatementFormValues = z.input<typeof statementFormSchema>;
