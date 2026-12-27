import { z } from 'zod';
import { daysInclusive } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';

/** What the platform takes (its PR 884), and next.config.ts leaves room for on its way there. */
export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DAYS = 366;
export const FILE_HELP = 'At most 10 MB and 150,000 lines.';

function fileProblem(file: File | null | undefined): string | null {
  if (!file) return 'Choose the file of the statement.';
  if (file.size === 0) return 'This file is empty. Choose another.';
  return file.size > MAX_STATEMENT_BYTES
    ? 'This file is larger than 10 MB. Import a shorter period at a time.'
    : null;
}

const day = (missing: string) => z.iso.date({ error: missing, abort: true });

export const statementFormSchema = z
  .object({
    accountId: z.string().regex(UUID_PATTERN, 'Choose the account.'),
    from: day('Enter the first day.'),
    to: day('Enter the last day.'),
    file: z
      .custom<File | null>(
        (value) => value === null || value === undefined || value instanceof File,
      )
      .superRefine((file, context) => {
        const problem = fileProblem(file);
        if (problem) context.addIssue({ code: 'custom', message: problem });
      })
      // Neither is let through above.
      .transform((file) => file ?? z.NEVER),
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
