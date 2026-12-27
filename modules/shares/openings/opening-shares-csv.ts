import type { OpeningShareImport } from './opening-shares-contract';

/**
 * The file of members' shares as the browser checks it before sending: its size, its encoding and its
 * first row. Every other rule is the platform's (`ShareOpeningCsv`), and nothing in the file is
 * changed on the way there.
 */

export const SHARES_CSV_COLUMNS = [
  'member_number',
  'product_code',
  'amount',
  'first_paid_on',
] as const;
export const SHARES_CSV_HEADER = SHARES_CSV_COLUMNS.join(',');
/** The platform's limit on the `csv` field, in UTF-16 units, as a string's length counts them. */
export const SHARES_CSV_MAX_LENGTH = 300_000;
/** No text within the length limit takes more bytes than this, so a bigger file isn't read. */
export const SHARES_CSV_MAX_FILE_BYTES = SHARES_CSV_MAX_LENGTH * 3 + 3;

export const SHARES_CSV_TOO_LARGE =
  'This file is too large. It can hold up to 300,000 characters and 2,000 rows. Split it into several files and load each.';

const TEMPLATE = 'Download the template and keep its first row unchanged.';

/** Ended as the platform ends a line: Windows, Unix or the lone `\r` of an old Mac export. */
const firstRow = (text: string) => (text.split(/\r\n|\r|\n/, 1)[0] ?? '').replace(/^\uFEFF/, '');

/** What is wrong with the file, in words, or `null` when it can be sent. */
export function sharesCsvProblem(text: string): string | null {
  if (text.trim() === '') {
    return 'This file is empty. Choose one with a header row and at least one member.';
  }
  if (text.length > SHARES_CSV_MAX_LENGTH) return SHARES_CSV_TOO_LARGE;
  if (text.includes('\uFFFD') || text.includes('\0')) {
    return "This file has characters that can't be read. Save it as CSV UTF-8, then choose it again.";
  }
  const header = firstRow(text);
  if (header === SHARES_CSV_HEADER) return null;
  return header.replaceAll(';', ',') === SHARES_CSV_HEADER
    ? 'This file separates its columns with semicolons. Save it with commas instead, then choose it again.'
    : `The first row isn't the expected header. ${TEMPLATE}`;
}

/** What each problem means and what to do about it, in our words. */
const MESSAGES: Readonly<Record<string, string>> = {
  header_invalid: `The first row isn't the expected header. ${TEMPLATE}`,
  no_rows: 'The file has a header but no members.',
  too_many_rows: 'The file has more than 2,000 rows. Split it into several files and load each.',
  column_count: "This row doesn't have exactly four columns. Check for a missing or extra comma.",
  quote_not_supported: "Remove the quotation marks. A value can't contain a comma or a quote.",
  value_missing: 'The member number or the product code is missing.',
  amount_invalid:
    'Write the amount as plain digits with a point, such as 1500.00, with no more decimals than the currency allows.',
  date_invalid: 'Write the date as day-month-year, such as 14-02-2019, or leave it blank.',
  member_unknown:
    'No admitted member who is staying has this number. Check it, or admit the member first.',
  product_unknown: 'No share product has this code.',
  first_paid_after_opening: 'The first payment is after the opening date.',
  row_repeated: 'An earlier row has the same member and product. Combine them into one row.',
};
/** A rule added on the platform before we have words for it. */
const UNKNOWN = "This row wasn't accepted. Compare it with what the file needs.";

export const sharesProblemMessage = (code: string): string =>
  Object.hasOwn(MESSAGES, code) ? (MESSAGES[code] ?? UNKNOWN) : UNKNOWN;

/** The rows as a table shows them, with how many more there are. */
export const sharesProblemRows = ({ problems, problemCount }: OpeningShareImport) => ({
  problems: problems.map(({ row, code }) => ({ row, message: sharesProblemMessage(code) })),
  more: Math.max(0, problemCount - problems.length),
});

const LISTED_ROWS = 10;

/** The rows above the law's limit in one sentence, the first ten by number. */
export function overCapSentence({
  overCapCount,
  overCapRows,
}: Pick<OpeningShareImport, 'overCapCount' | 'overCapRows'>): string {
  const listed = overCapRows.slice(0, LISTED_ROWS);
  const rest = overCapCount - listed.length;
  const rows = `${listed.length === 1 ? 'Row' : 'Rows'} ${listed.map(String).join(', ')}${
    rest > 0 ? ` and ${String(rest)} more` : ''
  }`;
  return `${rows} would leave a member with more of the share capital than the law allows. The file can still be loaded: the member just can't add more shares. Until every member is in, the total is incomplete and too many rows are listed.`;
}
