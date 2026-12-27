import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { FILE_PROFILE_MANAGE } from '../payments-permissions';
import type {
  ColumnMeaning,
  CsvLayout,
  Delimiter,
  Encoding,
  FileFormat,
  FileKind,
  LayoutStatus,
} from './file-layout-contract';

export const LAYOUTS_PATH = '/payments/file-layouts';
export const layoutPath = (layoutId: string) => `${LAYOUTS_PATH}/${layoutId}`;

export const managesLayouts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([FILE_PROFILE_MANAGE]));

export const KIND_LABELS: Record<FileKind, string> = {
  STATEMENT: 'Statements',
  PAYOUT_BATCH: 'Payment files',
  CHECKOFF_SCHEDULE: 'Lists for an employer',
  CHECKOFF_REMITTANCE: 'Files from an employer',
};

/** The same, said to somebody choosing one. */
export const KIND_CHOICES: Record<FileKind, string> = {
  STATEMENT: 'Statements from a bank or mobile money',
  PAYOUT_BATCH: 'Payment files we send to a bank or mobile money',
  CHECKOFF_SCHEDULE: 'Deduction lists we send to an employer',
  CHECKOFF_REMITTANCE: 'Deductions made, from an employer',
};

export const FORMAT_LABELS: Record<FileFormat, string> = {
  CSV: 'CSV',
  CAMT_053: 'camt.053',
  MT940: 'MT940',
};

export const STATUS_LABELS: Record<LayoutStatus, string> = {
  ACTIVE: 'Active',
  RETIRED: 'Retired',
};

/** The files we write; the others are read. */
export const isWritten = (kind: FileKind): boolean =>
  kind === 'PAYOUT_BATCH' || kind === 'CHECKOFF_SCHEDULE';

/** What each kind of file must have (platform `FileLayoutRules`), then what else it may have. A
 * statement also needs its money, in one of three ways (`moneyProblem`). */
export const REQUIRED_COLUMNS: Record<FileKind, readonly ColumnMeaning[]> = {
  STATEMENT: ['BOOKED_DATE', 'REFERENCE'],
  PAYOUT_BATCH: ['ACCOUNT', 'AMOUNT', 'REFERENCE'],
  CHECKOFF_SCHEDULE: ['PAYROLL_NUMBER', 'AMOUNT'],
  CHECKOFF_REMITTANCE: ['PAYROLL_NUMBER', 'AMOUNT'],
};
const OPTIONAL_COLUMNS: Record<FileKind, readonly ColumnMeaning[]> = {
  STATEMENT: [
    'MONEY_IN',
    'MONEY_OUT',
    'AMOUNT',
    'DIRECTION',
    'BALANCE',
    'DETAILS',
    'COUNTERPARTY',
    'MEMBER_NUMBER',
    'VALUE_DATE',
    'STATUS',
  ],
  PAYOUT_BATCH: [
    'BENEFICIARY_NAME',
    'BANK_CODE',
    'BRANCH_CODE',
    'PURPOSE',
    'SEQUENCE',
    'FIXED_TEXT',
  ],
  CHECKOFF_SCHEDULE: ['MEMBER_NAME', 'EMPLOYER_CODE', 'PERIOD', 'FIXED_TEXT'],
  CHECKOFF_REMITTANCE: ['MEMBER_NAME', 'REASON'],
};
export const columnsOf = (kind: FileKind): readonly ColumnMeaning[] => [
  ...REQUIRED_COLUMNS[kind],
  ...OPTIONAL_COLUMNS[kind],
];

export const MEANING_LABELS: Record<ColumnMeaning, string> = {
  BOOKED_DATE: 'Date booked',
  VALUE_DATE: 'Value date',
  REFERENCE: 'Reference',
  AMOUNT: 'Amount',
  MONEY_IN: 'Money in',
  MONEY_OUT: 'Money out',
  DIRECTION: 'In or out',
  BALANCE: 'Balance after',
  STATUS: 'Status',
  DETAILS: 'Details',
  COUNTERPARTY: 'Payer or payee',
  MEMBER_NUMBER: 'Member number',
  ACCOUNT: 'Account or phone number',
  SEQUENCE: 'Line number',
  BENEFICIARY_NAME: "Account holder's name",
  BANK_CODE: 'Bank code',
  BRANCH_CODE: 'Bank branch code',
  PURPOSE: 'Purpose',
  FIXED_TEXT: 'The same text on every line',
  PAYROLL_NUMBER: 'Payroll number',
  MEMBER_NAME: "Member's name",
  EMPLOYER_CODE: 'Employer code',
  PERIOD: 'Month',
  REASON: 'Reason not deducted',
};

export const DELIMITER_LABELS: Record<Delimiter, string> = {
  COMMA: 'Commas',
  SEMICOLON: 'Semicolons',
  TAB: 'Tabs',
};
export const ENCODING_LABELS: Record<Encoding, string> = {
  UTF_8: 'UTF-8 (most files)',
  WINDOWS_1252: 'Windows-1252 (some older programs)',
};
export const MARK_LABELS: Record<string, string> = {
  '.': 'Point',
  ',': 'Comma',
  ' ': 'Space',
  "'": 'Apostrophe',
};

const listed = (values: readonly string[]) => values.join(', ');

/** How a file is written, in one wording for the record and for the check before saving. */
export function layoutItems(kind: FileKind, layout: CsvLayout): { label: string; value: string }[] {
  const written = isWritten(kind);
  return [
    { label: 'Columns separated by', value: DELIMITER_LABELS[layout.delimiter] },
    { label: 'Characters', value: ENCODING_LABELS[layout.encoding] },
    { label: 'Line of headings', value: layout.hasHeader ? 'Yes' : 'No' },
    ...(written
      ? []
      : [
          { label: 'Lines skipped at the start', value: String(layout.skipLines) },
          { label: 'Lines skipped at the end', value: String(layout.footerLines) },
        ]),
    ...(layout.dateFormat === null
      ? []
      : [{ label: 'Dates written as', value: dateFormatLabel(layout.dateFormat) }]),
    { label: 'Decimal mark', value: MARK_LABELS[layout.decimalSeparator] ?? 'Other' },
    ...(written
      ? []
      : [
          {
            label: 'Thousands mark',
            value:
              layout.groupSeparator === null ? 'None' : (MARK_LABELS[layout.groupSeparator] ?? ''),
          },
        ]),
    ...(layout.direction === 'CODE'
      ? [
          { label: 'Money in is marked', value: listed(layout.inCodes) },
          { label: 'Money out is marked', value: listed(layout.outCodes) },
        ]
      : []),
    ...(layout.acceptedStatuses.length === 0
      ? []
      : [{ label: 'Only lines with the status', value: listed(layout.acceptedStatuses) }]),
  ];
}

/** The ways of writing a date the form offers, in the order they are tried on a sample: a day first
 * where a date can be read both ways. `example` is 28 December 2026, a quarter to two. */
const DATE_FORMATS: readonly { pattern: string; example: string }[] = [
  { pattern: 'dd/MM/yyyy', example: '28/12/2026' },
  { pattern: 'd/M/yyyy', example: '28/12/2026, with 1/2/2026 for 1 February' },
  { pattern: 'MM/dd/yyyy', example: '12/28/2026 (month first)' },
  { pattern: 'dd/MM/yy', example: '28/12/26' },
  { pattern: 'dd-MM-yyyy', example: '28-12-2026' },
  { pattern: 'dd.MM.yyyy', example: '28.12.2026' },
  { pattern: 'yyyy-MM-dd', example: '2026-12-28' },
  { pattern: 'yyyyMMdd', example: '20261228' },
  { pattern: 'dd MMM yyyy', example: '28 Dec 2026' },
  { pattern: 'dd-MMM-yyyy', example: '28-Dec-2026' },
  { pattern: 'dd-MMM-yy', example: '28-Dec-26' },
  { pattern: 'dd/MM/yyyy HH:mm', example: '28/12/2026 13:45' },
  { pattern: 'dd/MM/yyyy HH:mm:ss', example: '28/12/2026 13:45:59' },
  { pattern: 'dd-MM-yyyy HH:mm', example: '28-12-2026 13:45' },
  { pattern: 'dd-MM-yyyy HH:mm:ss', example: '28-12-2026 13:45:59' },
  { pattern: 'yyyy-MM-dd HH:mm', example: '2026-12-28 13:45' },
  { pattern: 'yyyy-MM-dd HH:mm:ss', example: '2026-12-28 13:45:59' },
  { pattern: "yyyy-MM-dd'T'HH:mm:ss", example: '2026-12-28T13:45:59' },
];
export const DATE_PATTERNS = DATE_FORMATS.map(({ pattern }) => pattern);

export const dateFormatLabel = (pattern: string): string =>
  DATE_FORMATS.find((format) => format.pattern === pattern)?.example ?? pattern;
