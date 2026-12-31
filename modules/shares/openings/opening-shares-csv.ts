import {
  DETAIL_PROBLEMS,
  detailProblemMessage,
} from '@/modules/accounting/opening-balances/opening-detail-csv';
import type { OpeningShareImport } from './opening-shares-contract';

/** The file of members' shares. Its rules are the platform's (`ShareOpeningCsv`). */

export const SHARES_CSV_HEADER = 'member_number,product_code,amount,first_paid_on';

/** The columns in the file's order, with what to put in each. */
export const SHARES_CSV_COLUMNS = [
  ['member_number', "The member's number, exactly as on their record. They must be admitted."],
  ['product_code', "The share product's code, such as ORDINARY."],
  ['amount', 'All they had paid by the opening date, in plain digits: 1500.00. 0 takes them out.'],
  ['first_paid_on', "When they first paid, as 14-02-2019, or blank if it isn't known."],
] as const;
export const SHARES_CSV_NOTES = [
  'Use one row for each member and product, up to 2,000 rows. Load several files for more members.',
  "A row replaces what is already here for the same member and product. Everyone who isn't in the file stays as they are.",
];

const MESSAGES: Readonly<Record<string, string>> = {
  ...DETAIL_PROBLEMS,
  column_count: "This row doesn't have exactly four columns. Check for a missing or extra comma.",
  value_missing: 'The member number or the product code is missing.',
  date_invalid: 'Write the date as day-month-year, such as 14-02-2019, or leave it blank.',
  product_unknown: 'No share product has this code.',
  first_paid_after_opening: 'The first payment is after the opening date.',
  row_repeated: 'An earlier row has the same member and product. Combine them into one row.',
};

export const sharesProblemMessage = (code: string): string => detailProblemMessage(code, MESSAGES);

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
