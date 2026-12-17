import { z } from 'zod';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { WEEK_PATTERNS } from '@/modules/accounting/reference-data';
import type { FiscalPeriod, FiscalYear } from './fiscal-contract';

const CODE_MESSAGE = 'Give a code of up to 32 characters.';
const NAME_MESSAGE = 'Give a name of up to 100 characters.';
const PERIOD_NAME_MESSAGE = 'Give a name of 1 to 100 characters.';
const DATE_MESSAGE = 'Pick a date.';
const ORDER_MESSAGE = "The end can't come before the start.";
const CONTIGUOUS_MESSAGE = 'Each period must start the day after the one before it ends.';
const MAX_PERIOD_DAYS = 366;

/** A calendar date in ISO `yyyy-MM-dd`, the form of a date input (`toWireDate` rejects the rest). */
function isCalendarIso(value: string): boolean {
  try {
    toWireDate(value);
    return true;
  } catch {
    return false;
  }
}

const isoDate = z.string({ error: DATE_MESSAGE }).refine(isCalendarIso, DATE_MESSAGE);

const code = z.string({ error: CODE_MESSAGE }).trim().min(1, CODE_MESSAGE).max(32, CODE_MESSAGE);

const name = z.string({ error: NAME_MESSAGE }).trim().min(1, NAME_MESSAGE).max(100, NAME_MESSAGE);

/** A whole number a form sends as text, within `[min, max]`. */
const whole = (min: number, max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .regex(/^\d+$/, message)
    .refine((value) => Number(value) >= min && Number(value) <= max, { error: message });

/** A checkbox as the browser sends it ('on' when checked) or as a boolean; absent is false. */
const checkbox = z
  .union([z.boolean(), z.enum(['true', 'on', 'false'])])
  .optional()
  .transform((value) => value === true || value === 'true' || value === 'on');

const weekPattern = z
  .string({ error: 'Choose a week pattern.' })
  .refine((value) => WEEK_PATTERNS.some((entry) => entry.value === value), {
    error: 'Choose a week pattern.',
  });

/** One EXPLICIT period row (contract C.2): dates in ISO, a name that is optional. */
const periodRow = z
  .object({
    startDate: isoDate,
    endDate: isoDate,
    name: z.string().trim().max(100, PERIOD_NAME_MESSAGE).optional(),
  })
  .refine((row) => !isCalendarIso(row.endDate) || row.endDate >= row.startDate, {
    error: ORDER_MESSAGE,
    path: ['endDate'],
  });

const PERIOD_COUNT_MESSAGE = 'A fiscal year has between 1 and 53 periods.';

/** The layout's fields, one object per kind: a field another kind uses is stripped, not refused. */
export const fiscalYearFormSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('CALENDAR_MONTHS'),
    code,
    name,
    startYear: whole(1900, 2200, 'Give a year from 1900 to 2200.'),
    startMonth: whole(1, 12, 'Choose a month from 1 to 12.'),
  }),
  z.object({
    kind: z.literal('WEEK_PATTERN'),
    code,
    name,
    startDate: isoDate,
    pattern: weekPattern,
    fiftyThirdWeek: checkbox,
  }),
  z.object({
    kind: z.literal('EXPLICIT'),
    code,
    name,
    periods: z
      .array(periodRow)
      .min(1, PERIOD_COUNT_MESSAGE)
      .max(53, PERIOD_COUNT_MESSAGE)
      .superRefine((rows, ctx) => {
        for (let index = 1; index < rows.length; index += 1) {
          const previous = rows[index - 1];
          const current = rows[index];
          if (previous === undefined || current === undefined) continue;
          if (
            !isCalendarIso(previous.endDate) ||
            !isCalendarIso(current.startDate) ||
            current.startDate !== addDays(previous.endDate, 1)
          ) {
            ctx.addIssue({ code: 'custom', message: CONTIGUOUS_MESSAGE });
            return;
          }
        }
      }),
  }),
  z
    .object({
      kind: z.literal('UNDIVIDED'),
      code,
      name,
      startDate: isoDate,
      endDate: isoDate,
    })
    .refine((year) => !isCalendarIso(year.endDate) || year.endDate >= year.startDate, {
      error: ORDER_MESSAGE,
      path: ['endDate'],
    }),
]);

export type FiscalYearFormValues = z.infer<typeof fiscalYearFormSchema>;

/**
 * The create form sends its EXPLICIT periods as one JSON string (FormData holds no arrays, R9):
 * parse that into `periods` before the layout is checked. A value that is not JSON leaves
 * `periods` absent, which the layout then refuses as a count.
 */
export const fiscalYearFromForm = z.preprocess((raw) => {
  if (typeof raw !== 'object' || raw === null || !('periodsJson' in raw)) return raw;
  if (typeof raw.periodsJson !== 'string') return raw;
  let periods: unknown;
  try {
    periods = JSON.parse(raw.periodsJson);
  } catch {
    periods = undefined;
  }
  return { ...raw, periods };
}, fiscalYearFormSchema);

/** The add-period form (contract C.2): at most 366 days, counted inclusively. */
export const addPeriodFormSchema = z
  .object({
    name: z
      .string({ error: PERIOD_NAME_MESSAGE })
      .trim()
      .min(1, PERIOD_NAME_MESSAGE)
      .max(100, PERIOD_NAME_MESSAGE),
    startDate: isoDate,
    endDate: isoDate,
  })
  .superRefine((value, ctx) => {
    if (!isCalendarIso(value.startDate) || !isCalendarIso(value.endDate)) return;
    if (value.endDate < value.startDate) {
      ctx.addIssue({ code: 'custom', message: ORDER_MESSAGE, path: ['endDate'] });
      return;
    }
    if (dayNumber(value.endDate) - dayNumber(value.startDate) + 1 > MAX_PERIOD_DAYS) {
      ctx.addIssue({
        code: 'custom',
        message: `A period can be at most ${MAX_PERIOD_DAYS} days.`,
        path: ['endDate'],
      });
    }
  });

export type AddPeriodFormValues = z.infer<typeof addPeriodFormSchema>;

const DAY_MS = 86_400_000;

/** The day number of an ISO date, for whole-day arithmetic in UTC. */
function dayNumber(iso: string): number {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/** An ISO date `days` after another. */
function addDays(iso: string, days: number): string {
  return new Date((dayNumber(iso) + days) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The start the add-period form pre-fills (Assumption 6): the day after the last period's end, or
 * the year's start for a year with none. The year and period carry wire dates (`dd-MM-yyyy`), so
 * both are read with `fromWireDate`, and the result is ISO for the date input.
 */
export function nextPeriodStart(
  year: Pick<FiscalYear, 'startDate'>,
  lastPeriod: Pick<FiscalPeriod, 'endDate'> | null,
): string {
  if (lastPeriod === null) return fromWireDate(year.startDate);
  return addDays(fromWireDate(lastPeriod.endDate), 1);
}
