import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  trimToMinorUnit,
} from '@/lib/accounting/money';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { journalTotals } from './journal-balance';
import type { ManualJournal } from './journal-contract';

/** A decimal amount as the form takes it: up to 17 digits before the point, 6 after it. */
const AMOUNT_PATTERN = /^\d{1,17}(\.\d{1,6})?$/;
/** A D.3 exchange rate: up to 10 digits before and after the point. */
const RATE_PATTERN = /^\d{1,10}(\.\d{1,10})?$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const AMOUNT_MESSAGE = 'Give an amount above zero, with up to 6 decimal places.';
const RATE_MESSAGE = 'Give a positive rate with up to 10 digits before and after the point.';
const DATE_MESSAGE = 'Choose a date.';

/** An ISO date (`yyyy-MM-dd`) that exists in the calendar, or blank for none. */
const optionalIsoDate = z.string().refine((value) => {
  if (value === '') return true;
  if (!ISO_DATE_PATTERN.test(value)) return false;
  try {
    toWireDate(value);
    return true;
  } catch {
    return false;
  }
}, DATE_MESSAGE);

/**
 * One line as the form holds it. Blank optional fields are '' and read as none. A line in the
 * functional currency carries no rate pair; a foreign line carries both or neither (R9).
 */
const lineSchema = z
  .object({
    accountId: z.string().regex(UUID_PATTERN, 'Choose an account.'),
    side: z.enum(['DEBIT', 'CREDIT'], { error: 'Choose debit or credit.' }),
    amount: z
      .string()
      .regex(AMOUNT_PATTERN, AMOUNT_MESSAGE)
      .refine((value) => AMOUNT_PATTERN.test(value) && isPositiveAmount(value), AMOUNT_MESSAGE),
    currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, such as USD.'),
    narrative: z
      .string()
      .trim()
      .max(500, "Keep the line's narrative to 500 characters.")
      .optional(),
    rate: z
      .string()
      .refine((value) => value === '' || (RATE_PATTERN.test(value) && isPositiveAmount(value)), {
        error: RATE_MESSAGE,
      }),
    functionalAmount: z
      .string()
      .refine((value) => value === '' || (AMOUNT_PATTERN.test(value) && isPositiveAmount(value)), {
        error: AMOUNT_MESSAGE,
      }),
    /** Settles a foreign monetary balance at its carried value (platform ADR 0058). */
    settlesAtCarrying: z.boolean().default(false),
  })
  .superRefine((line, ctx) => {
    // The decimal places the line's currency allows: checked only on a well-formed amount.
    if (AMOUNT_PATTERN.test(line.amount) && /^[A-Z]{3}$/.test(line.currencyCode)) {
      const allowed = currencyFractionDigits(line.currencyCode);
      if (fractionDigitsOf(trimToMinorUnit(line.amount, line.currencyCode)) > allowed) {
        ctx.addIssue({
          code: 'custom',
          path: ['amount'],
          message: `${line.currencyCode} amounts have at most ${allowed} decimal places.`,
        });
      }
    }
    if ((line.rate === '') !== (line.functionalAmount === '')) {
      ctx.addIssue({
        code: 'custom',
        path: ['rate'],
        message: 'Give both the rate and the functional amount, or neither.',
      });
    }
  });

export type JournalLineFormValues = z.input<typeof lineSchema>;

/** The header fields and the lines, as the form holds them. */
export interface JournalFormValues {
  title: string;
  narrative: string;
  externalReference: string;
  transactionDate: string;
  valueDate: string;
  postingDate: string;
  lines: JournalLineFormValues[];
}

/** Fields a header step validates on Continue (never on blur, WizardForm). */
export const HEADER_FIELDS = [
  'title',
  'narrative',
  'externalReference',
  'transactionDate',
  'valueDate',
  'postingDate',
] as const;

/** Fields the lines step validates on Continue. */
export const LINE_FIELDS = ['lines'] as const;

const LINE_COUNT_MESSAGE = 'A journal needs at least 2 lines.';

/**
 * The journal form. `functionalCurrency` drives the client's balance check (R10); the server's own
 * check is the authority, so the action validates with `journalFormSchemaFor(null)`.
 */
export function journalFormSchemaFor(functionalCurrency: string | null) {
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'Give the journal a title of up to 200 characters.')
        .max(200, 'Give the journal a title of up to 200 characters.'),
      narrative: z
        .string()
        .trim()
        .min(1, 'Say why this journal is needed, in up to 500 characters.')
        .max(500, 'Say why this journal is needed, in up to 500 characters.'),
      externalReference: z
        .string()
        .trim()
        .max(100, 'Keep the reference to 100 characters.')
        .optional()
        .transform((value) => value ?? ''),
      transactionDate: optionalIsoDate,
      valueDate: optionalIsoDate,
      postingDate: optionalIsoDate,
      lines: z
        .array(lineSchema, { error: LINE_COUNT_MESSAGE })
        .min(2, LINE_COUNT_MESSAGE)
        .max(200, 'A journal can have at most 200 lines.'),
    })
    .superRefine((journal, ctx) => {
      // The balance is checked only on lines whose amounts are well formed (money helpers throw
      // on anything else), and only when every functional amount is known.
      const well = journal.lines.every(
        (line) =>
          AMOUNT_PATTERN.test(line.amount) &&
          (line.functionalAmount === '' || AMOUNT_PATTERN.test(line.functionalAmount)),
      );
      // A count the lines array already refuses is not also a balance problem.
      if (!well || journal.lines.length < 2) return;
      const totals = journalTotals(
        journal.lines.map((line) => ({
          side: line.side,
          amount: line.amount,
          currencyCode: line.currencyCode,
          functionalAmount: line.functionalAmount === '' ? null : line.functionalAmount,
        })),
        functionalCurrency,
      );
      if (totals.balanced === false && totals.difference !== null) {
        const difference = totals.difference.replace(/^-/, '');
        ctx.addIssue({
          code: 'custom',
          path: ['lines'],
          message: `Debits and credits differ by ${difference}.`,
        });
      }
    });
}

/**
 * The action's form entries (`Object.fromEntries(formData)`) as the schema reads them: the lines
 * arrive as one JSON string (`linesJson`), parsed here. A malformed string reads as no lines, which
 * the schema refuses with the line-count sentence.
 */
export function journalFromForm(
  entries: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const { linesJson, ...rest } = entries;
  let lines: unknown = [];
  if (typeof linesJson === 'string') {
    try {
      lines = JSON.parse(linesJson);
    } catch {
      lines = [];
    }
  }
  return { ...rest, lines };
}

/** A journal's wire dates as ISO, or '' for none; a line in the functional currency drops its pair. */
function isoOrBlank(wire: string | null): string {
  return wire === null ? '' : fromWireDate(wire);
}

/**
 * The edit page's defaults: wire dates as ISO; a line in the functional currency drops its rate `1`
 * and functional amount (the form shows none for it); a foreign line keeps its pair.
 */
export function formValuesFromJournal(
  journal: Pick<
    ManualJournal,
    | 'title'
    | 'narrative'
    | 'externalReference'
    | 'transactionDate'
    | 'valueDate'
    | 'postingDate'
    | 'lines'
  >,
  functionalCurrency: string | null,
): JournalFormValues {
  return {
    title: journal.title,
    narrative: journal.narrative,
    externalReference: journal.externalReference ?? '',
    transactionDate: isoOrBlank(journal.transactionDate),
    valueDate: isoOrBlank(journal.valueDate),
    postingDate: isoOrBlank(journal.postingDate),
    lines: journal.lines.map((line) => {
      const inFunctional = functionalCurrency !== null && line.currencyCode === functionalCurrency;
      return {
        accountId: line.accountId,
        side: line.side === 'CREDIT' ? 'CREDIT' : 'DEBIT',
        amount: trimToMinorUnit(line.amount, line.currencyCode),
        currencyCode: line.currencyCode,
        narrative: line.narrative ?? '',
        rate: inFunctional ? '' : (line.functionalPerUnitRate ?? ''),
        functionalAmount: inFunctional
          ? ''
          : trimToMinorUnit(line.functionalAmount ?? '', functionalCurrency ?? 'USD'),
        settlesAtCarrying: line.settlesAtCarrying,
      };
    }),
  };
}
