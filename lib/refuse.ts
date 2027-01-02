import { z } from 'zod';

/**
 * Refuses a value inside a zod transform: adds an issue for each problem and returns zod's
 * `NEVER`, which zod discards because there are issues. `return refuse(context, …)` leaves the
 * transform's output type to what it returns when the value is good.
 */
export function refuse(
  context: z.RefinementCtx,
  ...problems: readonly { message: string; path?: PropertyKey[] }[]
): never {
  for (const problem of problems) context.addIssue({ code: 'custom', ...problem });
  return z.NEVER;
}
