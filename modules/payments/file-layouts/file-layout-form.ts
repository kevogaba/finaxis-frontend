import { z } from 'zod';
import {
  COLUMN_MEANINGS,
  DELIMITERS,
  ENCODINGS,
  FILE_FORMATS,
  FILE_KINDS,
  type ColumnMeaning,
  type CsvLayout,
} from './file-layout-contract';
import {
  columnsOf,
  DATE_PATTERNS,
  isWritten,
  MEANING_LABELS,
  REQUIRED_COLUMNS,
} from './file-layout-rules';

/** The new layout form's rules, read by the form and by its Server Action (platform
 * `FileLayoutRules`). */

export const CODE_MAX = 40;
export const NAME_MAX = 200;
export const TEXT_MAX = 100;
export const MAX_COLUMNS = 60;
const MAX_SKIPPED = 100;
const MAX_POSITION = 200;
/** The platform's limit on the headings, texts and codes together. */
const MAX_ALL_TEXTS = 5000;

const count = z
  .string()
  .trim()
  .refine(
    (value) => /^\d{1,3}$/.test(value) && Number(value) <= MAX_SKIPPED,
    `Enter a number from 0 to ${MAX_SKIPPED}.`,
  );

const shapeSchema = z.object({
  kind: z.enum(FILE_KINDS, 'Choose what the file is used for.'),
  format: z.enum(FILE_FORMATS, 'Choose the type of file.'),
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`),
  code: z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(
      z
        .string()
        .min(1, { error: 'Enter a code.', abort: true })
        .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
        .regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter, then use letters, digits and _ only.'),
    ),
  delimiter: z.enum(DELIMITERS),
  encoding: z.enum(ENCODINGS),
  hasHeader: z.enum(['true', 'false']),
  skipLines: count,
  footerLines: count,
  dateFormat: z.string(),
  decimalSeparator: z.enum(['.', ',']),
  /** '' for none. */
  groupSeparator: z.enum(['', ',', '.', ' ', "'"]),
  /** Whether the columns are a sample's, where one that isn't used says so with ''. */
  fromSample: z.boolean(),
  columns: z.array(
    z.object({
      header: z.string(),
      position: z.string(),
      meaning: z.enum(['', ...COLUMN_MEANINGS]),
      text: z.string(),
    }),
  ),
  inCodes: z.string(),
  outCodes: z.string(),
  acceptedStatuses: z.string(),
});
export type LayoutValues = z.output<typeof shapeSchema>;
/** What the form holds while it is filled in: the first choice is '' until it is made. */
export type LayoutFormValues = Omit<LayoutValues, 'kind'> & { kind: LayoutValues['kind'] | '' };
export type ColumnValues = LayoutValues['columns'][number];

/** Codes as typed, separated by commas. */
export const splitCodes = (typed: string): string[] =>
  typed
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code !== '');

const isShortText = (text: string) =>
  text.trim() !== '' && text.trim().length <= TEXT_MAX && !/\p{Cc}/u.test(text);

export const usesMeaning = (
  values: Pick<LayoutFormValues, 'columns'>,
  meaning: ColumnMeaning,
): boolean => values.columns.some((column) => column.meaning === meaning);

/** What is wrong with the way a statement says money came in or went out, or `null`. */
function moneyProblem(values: LayoutValues): string | null {
  const [inside, outside, amount, direction] = (
    ['MONEY_IN', 'MONEY_OUT', 'AMOUNT', 'DIRECTION'] as const
  ).map((meaning) => usesMeaning(values, meaning));
  if (amount) {
    return inside || outside ? 'Choose either Amount, or Money in with Money out, not both.' : null;
  }
  if (direction) return 'Choose the Amount column that In or out belongs to.';
  return inside && outside
    ? null
    : 'Choose the money: a Money in and a Money out column, or one Amount column.';
}

type Issue = readonly [path: (string | number)[], message: string];

function columnIssues(values: LayoutValues): Issue[] {
  const { kind, columns } = values;
  const hasHeader = values.hasHeader === 'true';
  const written = isWritten(kind);
  const allowed = columnsOf(kind);
  const timesUsed = (key: 'header' | 'position' | 'meaning', value: string) =>
    columns.filter((column) => column[key].trim() === value.trim()).length;
  return columns.flatMap((column, index): Issue[] => {
    const at = (field: string, message: string): Issue => [['columns', index, field], message];
    if (column.meaning === '') {
      // A file we write has all of its columns; one we read may have some we don't need.
      return values.fromSample && !written ? [] : [at('meaning', 'Choose what this column is.')];
    }
    const issues: Issue[] = [];
    if (!allowed.includes(column.meaning)) {
      issues.push(at('meaning', "This kind of file doesn't have this column."));
    } else if (column.meaning !== 'FIXED_TEXT' && timesUsed('meaning', column.meaning) > 1) {
      issues.push(at('meaning', `Only one column can be ${MEANING_LABELS[column.meaning]}.`));
    }
    if (hasHeader) {
      if (!isShortText(column.header)) {
        issues.push(at('header', `Enter the heading, of up to ${TEXT_MAX} characters.`));
      } else if (timesUsed('header', column.header) > 1) {
        issues.push(at('header', 'Two columns have this heading, so neither can be told apart.'));
      }
    } else if (!written) {
      const place = column.position.trim();
      if (!/^\d{1,3}$/.test(place) || Number(place) < 1 || Number(place) > MAX_POSITION) {
        issues.push(at('position', `Enter its place in the line, from 1 to ${MAX_POSITION}.`));
      } else if (timesUsed('position', place) > 1) {
        issues.push(at('position', 'Another column has this place.'));
      }
    }
    if (column.meaning === 'FIXED_TEXT' && !isShortText(column.text)) {
      issues.push(at('text', `Enter the text, of up to ${TEXT_MAX} characters.`));
    }
    return issues;
  });
}

function codeIssues(values: LayoutValues): Issue[] {
  const issues: Issue[] = [];
  const codes = (field: 'inCodes' | 'outCodes' | 'acceptedStatuses', missing: string) => {
    const typed = splitCodes(values[field]);
    if (typed.length === 0) issues.push([[field], missing]);
    else if (!typed.every(isShortText)) {
      issues.push([[field], `Keep each one to ${TEXT_MAX} characters.`]);
    }
    return typed;
  };
  if (usesMeaning(values, 'DIRECTION')) {
    const inside = codes('inCodes', 'Enter what the file writes for money in.');
    const outside = codes('outCodes', 'Enter what the file writes for money out.');
    if (inside.some((code) => outside.includes(code))) {
      issues.push([['outCodes'], 'Money in and money out need different marks.']);
    }
  }
  if (usesMeaning(values, 'STATUS')) {
    codes('acceptedStatuses', 'Enter the status of the lines to read.');
  }
  return issues;
}

function csvIssues(values: LayoutValues): Issue[] {
  const issues: Issue[] = [];
  if (!isWritten(values.kind) && values.groupSeparator === values.decimalSeparator) {
    issues.push([['groupSeparator'], 'Choose another mark than the decimal one.']);
  }
  const statement = values.kind === 'STATEMENT';
  if (statement && !DATE_PATTERNS.includes(values.dateFormat)) {
    issues.push([['dateFormat'], 'Choose how the file writes a date.']);
  }
  const missing = REQUIRED_COLUMNS[values.kind].filter((need) => !usesMeaning(values, need));
  const used = values.columns.filter((column) => column.meaning !== '');
  const whole =
    missing.length > 0
      ? `Choose the column for: ${missing.map((need) => MEANING_LABELS[need]).join(', ')}.`
      : used.length > MAX_COLUMNS
        ? `Use at most ${MAX_COLUMNS} columns.`
        : statement
          ? moneyProblem(values)
          : null;
  if (whole !== null) issues.push([['columns'], whole]);
  issues.push(...columnIssues(values));
  if (statement) issues.push(...codeIssues(values));
  const texts = [
    ...used.flatMap(({ header, text }) => [header, text]),
    ...[values.inCodes, values.outCodes, values.acceptedStatuses],
  ];
  if (new TextEncoder().encode(texts.join('')).length > MAX_ALL_TEXTS) {
    issues.push([['columns'], 'The headings and texts together are too long. Use fewer columns.']);
  }
  return issues;
}

export const layoutFormSchema = shapeSchema.superRefine((values, context) => {
  if (values.format !== 'CSV') {
    if (values.kind !== 'STATEMENT') {
      context.addIssue({
        code: 'custom',
        path: ['format'],
        message: 'Only a statement can be this type of file. Choose CSV.',
      });
    }
    return;
  }
  for (const [path, message] of csvIssues(values)) {
    context.addIssue({ code: 'custom', path, message });
  }
});

export const LAYOUT_DEFAULTS: LayoutFormValues = {
  kind: '',
  format: 'CSV',
  name: '',
  code: '',
  delimiter: 'COMMA',
  encoding: 'UTF_8',
  hasHeader: 'true',
  skipLines: '0',
  footerLines: '0',
  dateFormat: '',
  decimalSeparator: '.',
  groupSeparator: '',
  fromSample: false,
  columns: [],
  inCodes: '',
  outCodes: '',
  acceptedStatuses: '',
};

/** The layout the form describes; `null` for a published format, which states none. */
export function layoutOf(values: LayoutValues): CsvLayout | null {
  if (values.format !== 'CSV') return null;
  const hasHeader = values.hasHeader === 'true';
  const written = isWritten(values.kind);
  const statement = values.kind === 'STATEMENT';
  const coded = statement && usesMeaning(values, 'DIRECTION');
  return {
    columns: values.columns.flatMap(({ header, position, meaning, text }) =>
      meaning === ''
        ? []
        : [
            {
              meaning,
              header: hasHeader ? header.trim() : null,
              position: hasHeader || written ? null : Number(position),
              text: meaning === 'FIXED_TEXT' ? text.trim() : null,
            },
          ],
    ),
    delimiter: values.delimiter,
    encoding: values.encoding,
    hasHeader,
    skipLines: written ? 0 : Number(values.skipLines),
    footerLines: written ? 0 : Number(values.footerLines),
    dateFormat: statement ? values.dateFormat : null,
    decimalSeparator: values.decimalSeparator,
    // The platform writes amounts without thousands marks.
    groupSeparator: written || values.groupSeparator === '' ? null : values.groupSeparator,
    direction: !statement
      ? null
      : coded
        ? 'CODE'
        : usesMeaning(values, 'AMOUNT')
          ? 'SIGNED'
          : 'TWO_COLUMNS',
    inCodes: coded ? splitCodes(values.inCodes) : [],
    outCodes: coded ? splitCodes(values.outCodes) : [],
    acceptedStatuses:
      statement && usesMeaning(values, 'STATUS') ? splitCodes(values.acceptedStatuses) : [],
  };
}

/** What the platform is sent. */
export function layoutBody(values: LayoutValues) {
  const layout = layoutOf(values);
  return {
    code: values.code,
    name: values.name,
    kind: values.kind,
    format: values.format,
    layout: layout && {
      columns: layout.columns,
      delimiter: layout.delimiter,
      encoding: layout.encoding,
      has_header: layout.hasHeader,
      skip_lines: layout.skipLines,
      footer_lines: layout.footerLines,
      date_format: layout.dateFormat,
      decimal_separator: layout.decimalSeparator,
      group_separator: layout.groupSeparator,
      direction: layout.direction,
      in_codes: layout.inCodes,
      out_codes: layout.outCodes,
      accepted_statuses: layout.acceptedStatuses,
    },
  };
}
