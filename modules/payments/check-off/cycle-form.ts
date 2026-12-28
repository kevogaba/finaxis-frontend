import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';

const layoutId = z.string().regex(UUID_PATTERN, 'Choose the layout of the list.');

export const monthFormSchema = z.object({
  employerId: z.string().regex(UUID_PATTERN, 'Choose the employer.'),
  /** The first day of the month, `yyyy-mm-dd`. */
  month: z.string().regex(/^\d{4}-\d{2}-01$/, 'Choose the month.'),
  layoutId,
});
export type MonthFormValues = z.infer<typeof monthFormSchema>;

export const listFormSchema = z.object({ layoutId });
export type ListFormValues = z.infer<typeof listFormSchema>;
