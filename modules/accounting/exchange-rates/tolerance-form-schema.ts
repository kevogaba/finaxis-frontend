import { z } from 'zod';

export const MAX_BAND_BPS = 10_000;
export const MAX_RATE_AGE_DAYS = 31;

/** A whole number from 0 to `max`, kept as its digits. */
const wholeUpTo = (max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d{1,5}$/.test(value) && Number.parseInt(value, 10) <= max, message);

/**
 * A tolerance proposal. `functionalCurrency` is null when the caller can't read it; the platform
 * then refuses it.
 */
export function proposeToleranceSchemaFor(functionalCurrency: string | null) {
  return z
    .object({
      scope: z.enum(['default', 'currency'], { error: 'Choose what the tolerance covers.' }),
      currencyCode: z.string().trim().toUpperCase(),
      bandBps: wholeUpTo(MAX_BAND_BPS, 'Give a whole number from 0 to 10000.'),
      maxRateAgeDays: wholeUpTo(MAX_RATE_AGE_DAYS, 'Give a whole number of days from 0 to 31.'),
    })
    .superRefine((values, context) => {
      if (values.scope === 'default') return;
      const flag = (message: string) => {
        context.addIssue({ code: 'custom', path: ['currencyCode'], message });
      };
      if (!/^[A-Z]{3}$/.test(values.currencyCode)) flag('Use a three-letter code, such as USD.');
      else if (values.currencyCode === functionalCurrency) {
        flag(`${values.currencyCode} is your functional currency, so it needs no tolerance.`);
      }
    });
}

export type ProposeToleranceValues = z.input<ReturnType<typeof proposeToleranceSchemaFor>>;
