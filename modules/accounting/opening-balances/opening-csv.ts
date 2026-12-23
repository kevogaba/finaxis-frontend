/**
 * The import file as the browser checks it before sending: its size, its encoding and its first
 * row. Every other rule is the platform's, and nothing in the file is changed on the way there
 * (`OpeningCsvParser`; completion contract, 3.6).
 */

export const OPENING_CSV_COLUMNS = [
  'account_code',
  'branch_code',
  'currency',
  'direction',
  'amount',
  'exchange_rate',
  'subledger_item_count',
] as const;

export const OPENING_CSV_HEADER = OPENING_CSV_COLUMNS.join(',');
/** The platform's limit on the `csv` field, in UTF-16 units, as a string's length counts them. */
export const OPENING_CSV_MAX_LENGTH = 524_288;
/** Under both the platform's and the Server Action's 1 MiB body, with room for the other fields. */
const MAX_BODY_BYTES = 1_000_000;
/** No text within the length limit takes more bytes than this, so a bigger file isn't read. */
export const OPENING_CSV_MAX_FILE_BYTES = OPENING_CSV_MAX_LENGTH * 3 + 3;

export const CSV_TOO_LARGE =
  'This file is too large. It can hold up to 524,288 characters (about 500 KB) and 2,000 lines.';
const CSV_EMPTY = 'This file is empty. Choose one with a header row and at least one line.';
const CSV_ENCODING =
  "This file has characters that can't be read. Save it as CSV UTF-8, then choose it again.";
const CSV_SEMICOLONS =
  'This file separates its columns with semicolons. Save it with commas instead, then choose it again.';
const CSV_HEADER_WRONG =
  "The first row isn't the expected header. Download the template and keep its first row unchanged.";

const firstRow = (text: string) =>
  (text.split('\n', 1)[0] ?? '').replace(/^\uFEFF/, '').replaceAll('\r', '');

/** What is wrong with the file, in words, or `null` when it can be sent. */
export function openingCsvProblem(text: string): string | null {
  if (text.trim() === '') return CSV_EMPTY;
  if (
    text.length > OPENING_CSV_MAX_LENGTH ||
    new TextEncoder().encode(JSON.stringify(text)).length > MAX_BODY_BYTES
  ) {
    return CSV_TOO_LARGE;
  }
  if (text.includes('\uFFFD') || text.includes('\0')) return CSV_ENCODING;
  const header = firstRow(text);
  if (header === OPENING_CSV_HEADER) return null;
  return header.replaceAll(';', ',') === OPENING_CSV_HEADER ? CSV_SEMICOLONS : CSV_HEADER_WRONG;
}

/** The rows after the header; the platform ignores one line break at the end. */
export function openingCsvRowCount(text: string): number {
  return text.replace(/\r?\n$/, '').split('\n').length - 1;
}
