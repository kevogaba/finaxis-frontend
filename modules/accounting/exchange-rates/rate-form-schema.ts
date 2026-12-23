import { z } from 'zod';
import { isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { EXCHANGE_RATE_TYPES } from '../reference-data';

export const MAX_RATES = 100;

const RATE_PATTERN = /^\d{1,10}(\.\d{1,10})?$/;
const RATE_MESSAGE =
  'Give a rate above zero, with at most 10 digits on each side of the point and no commas.';

function isCalendarDate(value: string): boolean {
  try {
    toWireDate(value);
    return true;
  } catch {
    return false;
  }
}

const rowSchema = z.object({
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a three-letter code, such as USD.'),
  rateType: z
    .string()
    .refine(
      (value) => EXCHANGE_RATE_TYPES.some((type) => type.value === value),
      'Choose daily or closing.',
    ),
  rateDate: z.string().refine(isCalendarDate, 'Choose a date.'),
  rate: z
    .string()
    .trim()
    .refine((value) => RATE_PATTERN.test(value) && isPositiveAmount(value), RATE_MESSAGE),
});

export type RateRowValues = z.input<typeof rowSchema>;
export interface ProposeRatesValues {
  rates: RateRowValues[];
}

/**
 * The proposal: 1 to 100 rows. The platform refuses a whole batch without saying which row is at
 * fault, so what can be found here is said on its row: a repeated currency, type and date, and the
 * functional currency (`null` when the caller can't read it; the platform then refuses it).
 */
export function proposeRatesSchemaFor(functionalCurrency: string | null) {
  return z.object({
    rates: z
      .array(rowSchema)
      .min(1, 'Add at least one rate.')
      .max(MAX_RATES, `Propose at most ${MAX_RATES} rates at once.`)
      .superRefine((rows, context) => {
        const seen = new Map<string, number>();
        rows.forEach((row, index) => {
          const flag = (message: string) => {
            context.addIssue({ code: 'custom', path: [index, 'currencyCode'], message });
          };
          if (row.currencyCode === functionalCurrency) {
            flag(`${row.currencyCode} is your functional currency, so it needs no rate.`);
          }
          const key = `${row.currencyCode}|${row.rateType}|${row.rateDate}`;
          const first = seen.get(key);
          if (first === undefined) seen.set(key, index);
          else {
            flag(`Rate ${first + 1} has the same currency, type and date. Keep one of them.`);
          }
        });
      }),
  });
}

/** The rows travel as one JSON string, since FormData holds no arrays. */
export function ratesFromForm(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('ratesJson' in value)) return value;
  const { ratesJson, ...rest } = value;
  let rates: unknown = [];
  try {
    if (typeof ratesJson === 'string') rates = JSON.parse(ratesJson);
  } catch {
    // Left empty: the schema then asks for at least one rate.
  }
  return { ...rest, rates };
}

/** A new row. It repeats the row before it, since a batch is usually one day's rates. */
export function blankRow(previous?: RateRowValues): RateRowValues {
  return {
    currencyCode: '',
    rateType: previous?.rateType ?? 'DAILY',
    rateDate: previous?.rateDate ?? '',
    rate: '',
  };
}

/** Whether a whole ISO date is after another; a half-typed or invalid date is not. */
export function isAfter(date: string, reference: string): boolean {
  return isCalendarDate(date) && date > reference;
}
