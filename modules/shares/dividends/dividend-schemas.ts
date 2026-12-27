import { z } from 'zod';
import { compareAmounts, trimTrailingZeros } from '@/lib/accounting/money';
import { uuidSchema } from '@/lib/api/wire';
import { documentFile } from '@/modules/members/applications/documents-schema';

/** The platform's limits: a percentage of at most four decimals, and a reference's length. */
const RATE = /^\d{1,3}(\.\d{1,4})?$/;
export const REFERENCE_MAX = 200;

const rate = z
  .string()
  .trim()
  .refine((value) => value === '' || (RATE.test(value) && compareAmounts(value, '100') <= 0), {
    error: 'Enter a percentage from 0 to 100, with at most 4 decimals.',
  });

/** One rate for each product by its id; a blank one earns nothing. */
const rates = z.record(uuidSchema, rate).superRefine((values, context) => {
  // Said at the last one: by then every step of a long form has been filled in.
  const last = Object.keys(values).at(-1);
  const earns = Object.values(values).some(
    (value) => value !== '' && RATE.test(value) && compareAmounts(value, '0') > 0,
  );
  if (last === undefined || earns || Object.values(values).some((v) => v && !RATE.test(v))) {
    return;
  }
  context.addIssue({
    code: 'custom',
    path: [last],
    message: 'Enter a rate above 0 for at least one product.',
  });
});

/** The rates that are sent: the ones filled in. The schema keeps the form's own shape, because the
 * browser and the server both check it. */
export const filledRates = (values: Readonly<Record<string, string>>) =>
  Object.entries(values)
    .filter(([, value]) => value !== '')
    .map(([productId, ratePercent]) => ({ productId, ratePercent }));

export const declareFormSchema = z.object({
  appropriationId: z.string().refine((value) => uuidSchema.safeParse(value).success, {
    error: 'Choose the surplus the dividend is paid from.',
  }),
  rates,
});
export const ratesFormSchema = z.object({ rates });
export type DividendFormValues = z.input<typeof declareFormSchema>;

export const evidenceFormSchema = z.object({ file: documentFile });
export type EvidenceFormValues = z.input<typeof evidenceFormSchema>;

/** Fields a form, or one step of it, holds at most (AGENTS.md). */
const FIELDS_MAX = 8;

/** The products of each step of a form of rates, or `null` where one page holds them all with the
 * `others` fields beside them. */
export function rateSteps<P>(products: readonly P[], others: number): P[][] | null {
  if (products.length + others <= FIELDS_MAX) return null;
  return Array.from({ length: Math.ceil(products.length / FIELDS_MAX) }, (_, step) =>
    products.slice(step * FIELDS_MAX, (step + 1) * FIELDS_MAX),
  );
}

/** What a form of rates opens on: every product, with the rate it has now. */
export const rateValues = (
  products: readonly { id: string }[],
  current: readonly { productId: string; ratePercent: string }[] = [],
): Record<string, string> =>
  Object.fromEntries(
    products.map(({ id }) => {
      const held = current.find(({ productId }) => productId === id);
      return [id, held ? trimTrailingZeros(held.ratePercent) : ''];
    }),
  );
