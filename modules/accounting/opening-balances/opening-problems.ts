import type { RowProblemCode, RowProblems } from '@/lib/accounting/row-problems';

/** What each row problem means and what to do about it, in our words. Client-safe. */
export const ROW_PROBLEM_MESSAGES: Readonly<Record<RowProblemCode, string>> = {
  header_invalid:
    "The first row isn't the expected header. Download the template and keep its first row unchanged.",
  quote_not_supported: "Remove the quotation marks. A value can't contain a comma or a quote.",
  column_count:
    "This row doesn't have exactly seven columns. Check for a missing or extra comma, or a blank row.",
  direction_invalid: 'The direction must be DEBIT or CREDIT, in capitals.',
  number_invalid:
    'Write the amount and rate as plain digits with a point (no commas, signs or symbols), and the item count as a whole number above zero.',
  account_unknown: "This account isn't in the chart of accounts. Check it.",
  account_not_postable:
    "This account can't take postings: it's a header, inactive or not yet approved. Choose another account.",
  account_restricted:
    'The inter-branch account is filled in automatically when the batch posts. Remove this line.',
  branch_unknown: "This branch doesn't exist. Check it, or leave it blank for the head office.",
  currency_mismatch: "The currency must be the account's own currency.",
  amount_invalid:
    'The amount must be above zero, with no more decimal places than its currency allows and at most 17 digits before the point.',
  rate_invalid:
    'Give a rate above zero for a foreign-currency account, and 1 or nothing for one in the functional currency.',
  rounds_to_zero:
    'This amount converts to less than the smallest unit of the functional currency. Check the amount and rate.',
  duplicate_account:
    'Another line already has this account and branch. Combine them into one line.',
};

export interface RowProblemView {
  row: number;
  message: string;
}

/** The rows as a table shows them. */
export function rowProblemViews(problems: RowProblems): RowProblemView[] {
  return problems.rows.map(({ row, code }) => ({ row, message: ROW_PROBLEM_MESSAGES[code] }));
}

/** One line's problem by its code, for a read that names lines one at a time. */
export function lineProblemMessage(code: string): string {
  return Object.hasOwn(ROW_PROBLEM_MESSAGES, code)
    ? ROW_PROBLEM_MESSAGES[code as RowProblemCode]
    : "This line isn't valid any more. Check its account, branch and amount.";
}

const LISTED = 5;

/** The rows as one message, for a dialog that has no table: the first few lines, then a count. */
export function rowProblemSummary(problems: RowProblems): string {
  const listed = problems.rows
    .slice(0, LISTED)
    .map(({ row, code }) => `Line ${String(row)}: ${ROW_PROBLEM_MESSAGES[code]}`);
  const rest = problems.rows.length - listed.length + problems.more;
  const more =
    rest === 0 ? [] : [rest === 1 ? 'And 1 more line.' : `And ${String(rest)} more lines.`];
  return [...listed, ...more].join(' ');
}
