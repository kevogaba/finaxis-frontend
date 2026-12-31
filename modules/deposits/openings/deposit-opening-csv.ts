import {
  DETAIL_PROBLEMS,
  detailProblemMessage,
} from '@/modules/accounting/opening-balances/opening-detail-csv';
import type { DepositFamily } from '../families';

/** The files of members' deposits and savings. Their rules are the platform's
 * (`DepositOpeningCsv`). */

type Column = readonly [column: string, help: string];

const MEMBER: Column = [
  'member_number',
  "The member's number, exactly as on their record. They must be admitted.",
];

/** The columns in each file's order, with what to put in them. */
export const DEPOSIT_CSV_COLUMNS: Record<DepositFamily, readonly Column[]> = {
  bosa: [
    MEMBER,
    ['product_code', "The product's code, such as DEPOSITS."],
    ['amount', 'All they held on the opening date, in plain digits: 48000.00. 0 takes them out.'],
    [
      'monthly_amount',
      'What they agreed to pay each month, or blank. It counts from the month that starts after the opening date.',
    ],
  ],
  savings: [
    MEMBER,
    ['product_code', "The product's code, such as ORDINARY."],
    [
      'old_account_number',
      "The account's number in the old books. A member can have several accounts, each on its own row.",
    ],
    ['amount', 'What it held on the opening date, in plain digits: 1500.00. 0 takes it out.'],
    [
      'last_activity_on',
      'When the member last used it, as 14-02-2026, or blank. It decides when the account counts as dormant.',
    ],
    ['accrued_interest', 'Interest it had earned but not yet been paid, or blank.'],
    ['rate_percent', 'Only for a fixed or call deposit: what it earns a year, such as 10.5.'],
    ['placed_on', 'Only for a fixed or call deposit: the day it started.'],
    ['matures_on', 'Only for a fixed deposit: the day it ends, after the opening date.'],
    [
      'instruction',
      'Only for a fixed deposit: ROLL_PRINCIPAL starts it again with the amount, ROLL_ALL with the amount and its interest. Staff can change it later.',
    ],
  ],
};

export const depositCsvHeader = (family: DepositFamily): string =>
  DEPOSIT_CSV_COLUMNS[family].map(([column]) => column).join(',');

export const DEPOSIT_CSV_NOTES: Record<DepositFamily, readonly string[]> = {
  bosa: [
    'Use one row for each member and product, up to 2,000 rows. Load several files for more members.',
    "A row replaces what is already here for the same member and product. Everyone who isn't in the file stays as they are.",
  ],
  savings: [
    'Use one row for each account, up to 2,000 rows. Load several files for more accounts.',
    "A row replaces what is already here for the same product and old account number. Every account that isn't in the file stays as it is.",
  ],
};

const TERM =
  'A fixed deposit needs its rate, the day it started, the day it ends (after the opening date) and what happens then. A call deposit needs its rate and the day it started. Either needs a product with approved rules. Leave all four blank for any other account.';

const MESSAGES: Readonly<Record<string, string>> = {
  ...DETAIL_PROBLEMS,
  'deposits.amount_invalid': DETAIL_PROBLEMS.amount_invalid ?? '',
  column_count:
    "This row doesn't have as many columns as the first one. Check for a missing or extra comma.",
  value_missing:
    'Something that is always needed is missing. A fixed or call deposit also needs its rate and the day it started.',
  old_number_invalid:
    'Write the old account number with letters, digits, spaces and . / _ - only, up to 60 characters.',
  rate_invalid: 'Write the rate as plain digits, such as 10.5.',
  date_invalid: 'Write dates as day-month-year, such as 14-02-2026.',
  instruction_invalid: 'Write ROLL_PRINCIPAL or ROLL_ALL.',
  product_unknown: 'No product of this kind has this code.',
  'deposits.opening_term_invalid': TERM,
  'deposits.opening_line_invalid': "This row states something this product doesn't have.",
  'deposits.opening_line_repeated': 'An earlier row is for the same account. Combine them.',
  'deposits.opening_last_use_invalid': 'The last use is after the opening date.',
  'deposits.member_not_eligible': 'Only an admitted member who is not leaving can be listed.',
  'deposits.account_closed': "The member's account of this product is closed.",
};

export const depositProblemMessage = (code: string): string => detailProblemMessage(code, MESSAGES);
