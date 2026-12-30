import { z } from 'zod';

/**
 * A file of members' balances behind a batch, as the browser checks it before sending: its size, its
 * encoding and its first row. Every other rule is the platform's, and nothing in the file is changed
 * on the way there.
 */

/** The platform's limit on the `csv` field, in UTF-16 units, as a string's length counts them. */
export const DETAIL_CSV_MAX_LENGTH = 300_000;
/** No text within the length limit takes more bytes than this, so a bigger file isn't read. */
export const DETAIL_CSV_MAX_FILE_BYTES = DETAIL_CSV_MAX_LENGTH * 3 + 3;

export const DETAIL_CSV_TOO_LARGE =
  'This file is too large. It can hold up to 300,000 characters and 2,000 rows. Split it into several files and load each.';

export const DETAIL_HEADER_WRONG =
  "The first row isn't the expected header. Download the template and keep its first row unchanged.";

/** Ended as the platform ends a line: Windows, Unix or the lone `\r` of an old Mac export. */
const firstRow = (text: string) => (text.split(/\r\n|\r|\n/, 1)[0] ?? '').replace(/^\uFEFF/, '');

/** What is wrong with the file, in words, or `null` when it can be sent. */
export function detailCsvProblem(text: string, header: string): string | null {
  if (text.trim() === '') {
    return 'This file is empty. Choose one with a header row and at least one member.';
  }
  if (text.length > DETAIL_CSV_MAX_LENGTH) return DETAIL_CSV_TOO_LARGE;
  if (text.includes('\uFFFD') || text.includes('\0')) {
    return "This file has characters that can't be read. Save it as CSV UTF-8, then choose it again.";
  }
  const first = firstRow(text);
  if (first === header) return null;
  return first.replaceAll(';', ',') === header
    ? 'This file separates its columns with semicolons. Save it with commas instead, then choose it again.'
    : DETAIL_HEADER_WRONG;
}

/** What each problem of a row means and what to do about it, in our words, whatever the file holds. */
export const DETAIL_PROBLEMS: Readonly<Record<string, string>> = {
  header_invalid: DETAIL_HEADER_WRONG,
  no_rows: 'The file has a header but no members.',
  too_many_rows: 'The file has more than 2,000 rows. Split it into several files and load each.',
  quote_not_supported: "Remove the quotation marks. A value can't contain a comma or a quote.",
  amount_invalid:
    'Write the amount as plain digits with a point, such as 1500.00, with no more decimals than the currency allows.',
  member_unknown:
    'No admitted member who is staying has this number. Check it, or admit the member first.',
};
/** A rule added on the platform before we have words for it. */
const UNKNOWN = "This row wasn't accepted. Compare it with what the file needs.";

export const detailProblemMessage = (
  code: string,
  messages: Readonly<Record<string, string>>,
): string => (Object.hasOwn(messages, code) ? (messages[code] ?? UNKNOWN) : UNKNOWN);

/** The file on its way: as JSON, because a form field's own line breaks are rewritten. */
export const detailCsvField = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: 'custom', message: 'Choose the file again.' });
      return z.NEVER;
    }
  })
  .pipe(z.string().min(1).max(DETAIL_CSV_MAX_LENGTH));

/** What every module's import says, beside the figures of its own. */
export interface DetailImportReport {
  rowCount: number;
  problemCount: number;
  problems: readonly { row: number; code: string }[];
}

/** The rows as a table shows them, with how many more there are. */
export const detailProblemRows = (
  { problems, problemCount }: DetailImportReport,
  messageOf: (code: string) => string,
) => ({
  problems: problems.map(({ row, code }) => ({ row, message: messageOf(code) })),
  more: Math.max(0, problemCount - problems.length),
});

/** One cell of a one-row file: a comma or a quote would end it. */
export const csvCell = (missing: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, { error: missing, abort: true })
    .max(max, `Keep this to ${String(max)} characters.`)
    .regex(/^[^",\r\n]+$/, "This can't contain commas or quotation marks.");
