import {
  DETAIL_PROBLEMS,
  detailProblemMessage,
} from '@/modules/accounting/opening-balances/opening-detail-csv';

/** The file of old loans. Its rules are the platform's (`LoanOpeningCsv`). */

/** The columns in the file's order, with what to put in them. */
export const LOAN_CSV_COLUMNS: readonly (readonly [column: string, help: string])[] = [
  [
    'member_number',
    "The borrower's number, exactly as on their record. They must be admitted and not leaving.",
  ],
  ['product_code', "The loan product's code, such as NORMAL. The product needs approved rules."],
  ['old_loan_number', "The loan's number in the old books. The loan keeps it."],
  ['paid_out_on', 'The day the loan was paid out, as 14-02-2025.'],
  ['original_principal', 'What was lent, in plain digits: 120000.00.'],
  [
    'principal',
    'What is still owed of it on the opening date, late or not: 80000.00. 0 takes the loan out.',
  ],
  ['accrued_interest', 'Interest earned by the opening date but not yet paid, or blank.'],
  ['fees', 'Charges that are due and not paid, or blank.'],
  ['penalties', 'Penalties that are due and not paid, or blank.'],
  ['principal_overdue', 'The part of principal that is late, or blank.'],
  ['interest_overdue', 'The part of accrued_interest that is late, or blank.'],
  [
    'overdue_since',
    'Only when something is late: the day the oldest payment that is not fully paid was due.',
  ],
  ['annual_rate', 'The interest a year, such as 12. The loan keeps it.'],
  [
    'instalments_left',
    'How many payments are not due yet. 0 when the last one has passed, and then all that is owed is late.',
  ],
  [
    'next_due_on',
    'The day the next payment is due, after the opening date. Blank when none is left.',
  ],
  ['times_restructured', 'How often the loan was given new terms, or blank.'],
  ['pledged_amount', "What is kept back from the member's own deposits for this loan, or blank."],
];

export const LOAN_CSV_HEADER = LOAN_CSV_COLUMNS.map(([column]) => column).join(',');

export const LOAN_CSV_NOTES: readonly string[] = [
  'Use one row for each loan, up to 2,000 rows. Load several files for more loans.',
  "A row replaces what is already here for the same old loan number. Every loan that isn't in the file stays as it is.",
];

const MESSAGES: Readonly<Record<string, string>> = {
  ...DETAIL_PROBLEMS,
  column_count:
    "This row doesn't have as many columns as the first one. Check for a missing or extra comma.",
  value_missing: 'Something that is always needed is missing.',
  old_number_invalid:
    'Write the old loan number with letters, digits, spaces and . / _ - only, up to 60 characters.',
  rate_invalid: 'Write the rate as plain digits, such as 12 or 10.5.',
  count_invalid: 'Write the payments left and the times restructured as whole numbers.',
  date_invalid: 'Write dates as day-month-year, such as 14-02-2026.',
  product_unknown: 'No loan product has this code.',
  'lending.opening_product_unknown': 'No loan product has this code.',
  'lending.opening_terms_missing':
    "This product has no approved rules yet, so its loans can't be opened.",
  'lending.opening_number_invalid':
    'Write the old loan number with letters, digits, spaces and . / _ - only, up to 60 characters.',
  'lending.opening_number_repeated': 'An earlier row has the same old loan number.',
  'lending.opening_number_taken': 'Another loan already has this number.',
  'lending.opening_amount_invalid':
    "An amount doesn't fit. What is still owed can't be more than what was lent, what is late can't be more than what is owed, and no amount has more decimals than the currency allows.",
  'lending.opening_date_invalid':
    'A date doesn\'t fit. The loan was paid out before the opening date. "Late since" is needed exactly when something is late, after the loan was paid out and no later than the opening date.',
  'lending.opening_instalments_invalid':
    "The payments left don't fit. With payments left, the next one is due after the opening date, not all of the principal is late, and enough is owed for each of them. With none left, all that is owed is late and there is no next day.",
  'lending.opening_loan_terms_invalid':
    'The yearly rate is from 0 to 200 percent, and a loan was restructured at most 99 times.',
  'lending.opening_member_not_eligible':
    'Only an admitted member who is not leaving can be listed.',
};

export const loanProblemMessage = (code: string): string => detailProblemMessage(code, MESSAGES);
