import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * How each bank, mobile-money provider and employer lays out its files
 * (`/api/v1/tenant/payment-file-profiles`, platform #568, ADR 0067 M9). A layout never changes: a new
 * one is a new record. A published format (camt.053, MT940) states no columns.
 */

export const FILE_KINDS = [
  'STATEMENT',
  'PAYOUT_BATCH',
  'CHECKOFF_SCHEDULE',
  'CHECKOFF_REMITTANCE',
] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const FILE_FORMATS = ['CSV', 'CAMT_053', 'MT940'] as const;
export type FileFormat = (typeof FILE_FORMATS)[number];

export const LAYOUT_STATUSES = ['ACTIVE', 'RETIRED'] as const;
export type LayoutStatus = (typeof LAYOUT_STATUSES)[number];

export const COLUMN_MEANINGS = [
  'BOOKED_DATE',
  'VALUE_DATE',
  'AMOUNT',
  'MONEY_IN',
  'MONEY_OUT',
  'DIRECTION',
  'BALANCE',
  'STATUS',
  'DETAILS',
  'COUNTERPARTY',
  'MEMBER_NUMBER',
  'REFERENCE',
  'ACCOUNT',
  'SEQUENCE',
  'BENEFICIARY_NAME',
  'BANK_CODE',
  'BRANCH_CODE',
  'PURPOSE',
  'FIXED_TEXT',
  'PAYROLL_NUMBER',
  'MEMBER_NAME',
  'EMPLOYER_CODE',
  'PERIOD',
  'REASON',
] as const;
export type ColumnMeaning = (typeof COLUMN_MEANINGS)[number];

export const DELIMITERS = ['COMMA', 'SEMICOLON', 'TAB'] as const;
export type Delimiter = (typeof DELIMITERS)[number];
export const ENCODINGS = ['UTF_8', 'WINDOWS_1252'] as const;
export type Encoding = (typeof ENCODINGS)[number];

const layoutSchema = z
  .object({
    columns: z.array(
      z.object({
        meaning: z.enum(COLUMN_MEANINGS),
        header: z.string().nullable(),
        position: z.number().int().nullable(),
        text: z.string().nullable(),
      }),
    ),
    delimiter: z.enum(DELIMITERS),
    encoding: z.enum(ENCODINGS),
    has_header: z.boolean(),
    skip_lines: z.number().int(),
    footer_lines: z.number().int(),
    date_format: z.string().nullable(),
    decimal_separator: z.string(),
    group_separator: z.string().nullable(),
    direction: z.enum(['TWO_COLUMNS', 'SIGNED', 'CODE']).nullable(),
    in_codes: z.array(z.string()),
    out_codes: z.array(z.string()),
    accepted_statuses: z.array(z.string()),
  })
  .transform((layout) => ({
    columns: layout.columns,
    delimiter: layout.delimiter,
    encoding: layout.encoding,
    hasHeader: layout.has_header,
    skipLines: layout.skip_lines,
    footerLines: layout.footer_lines,
    dateFormat: layout.date_format,
    decimalSeparator: layout.decimal_separator,
    groupSeparator: layout.group_separator,
    direction: layout.direction,
    inCodes: layout.in_codes,
    outCodes: layout.out_codes,
    acceptedStatuses: layout.accepted_statuses,
  }));

/** How a CSV file is laid out. */
export type CsvLayout = z.output<typeof layoutSchema>;

export const fileLayoutSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    kind: z.enum(FILE_KINDS),
    format: z.enum(FILE_FORMATS),
    layout: layoutSchema.nullable(),
    status: z.enum(LAYOUT_STATUSES),
    created_at: instantSchema,
  })
  .transform(({ created_at: createdAt, ...rest }) => ({ ...rest, createdAt }));

export type FileLayout = z.output<typeof fileLayoutSchema>;

export const fileLayoutPageSchema = pageSchema(fileLayoutSchema);
