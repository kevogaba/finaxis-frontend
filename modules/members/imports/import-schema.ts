import { z } from 'zod';
import { refuse } from '@/lib/refuse';

/** What the platform takes, and next.config.ts leaves room for on its way there. */
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const NO_FILE = 'Choose a file.';

function importFileProblem(file: File | null | undefined): string | null {
  if (!file) return NO_FILE;
  if (file.size === 0) return 'This file is empty. Choose another.';
  // By its name: Windows calls a CSV file an Excel one.
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Choose a CSV file.';
  return file.size > MAX_IMPORT_BYTES
    ? 'This file is larger than 5 MB. Split it into several files.'
    : null;
}

export const importFormSchema = z.object({
  file: z
    .custom<File | null>((value) => value === null || value === undefined || value instanceof File)
    .superRefine((file, context) => {
      const problem = importFileProblem(file);
      if (problem) context.addIssue({ code: 'custom', message: problem });
    })
    // Neither is let through above.
    .transform((file, context) => file ?? refuse(context, { message: NO_FILE })),
});
export type ImportFormValues = z.input<typeof importFormSchema>;
