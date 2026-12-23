import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { uuidSchema } from '@/lib/api/wire';

/**
 * The pack version write rules (`POST`/`PATCH .../versions`, `submit`, `withdraw`, `return`,
 * `reject`, `approve`; ADR 0060 W1). Client-safe: the form and the Server Action read the same
 * schemas. A parameter's value is never passed through `Number`, except an INTEGER, which the
 * platform's own pattern (at most 15 digits) keeps exact.
 *
 * Length units follow the platform: a key and a citation are counted in UTF-16 units (the DTO's
 * `@Size`), a change summary and a reason in code points (`PackVersionControls`).
 */

export const PARAMETER_VALUE_TYPES = [
  'BOOLEAN',
  'INTEGER',
  'DECIMAL',
  'PERCENT',
  'MONEY',
  'MONTH_DAY',
  'LANGUAGE',
  'LANGUAGE_LIST',
  'CURRENCY',
  'TIMEZONE',
  'ENUM',
] as const;
export type ParameterValueType = (typeof PARAMETER_VALUE_TYPES)[number];

/** A type the form offers: an ENUM is either one member or a list of members (still `ENUM` on the wire). */
export type TypeChoice = ParameterValueType | 'ENUM_LIST';

export const TYPE_CHOICES: readonly TypeChoice[] = [
  ...PARAMETER_VALUE_TYPES.filter((type) => type !== 'ENUM'),
  'ENUM',
  'ENUM_LIST',
];

export const TYPE_CHOICE_LABELS: Record<TypeChoice, string> = {
  BOOLEAN: 'Yes or no',
  INTEGER: 'Whole number',
  DECIMAL: 'Decimal',
  PERCENT: 'Percentage',
  MONEY: 'Amount of money',
  MONTH_DAY: 'Day and month',
  LANGUAGE: 'Language',
  LANGUAGE_LIST: 'List of languages',
  CURRENCY: 'Currency',
  TIMEZONE: 'Time zone',
  ENUM: 'One of a set',
  ENUM_LIST: 'Several of a set',
};

export const SUMMARY_MAX = 2000;
export const REASON_MAX = 500;
export const CITATION_MAX = 500;
export const KEY_MAX = 100;
export const PARAMETERS_MAX = 100;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const INTEGER_TEXT = /^-?\d{1,15}$/;
const DECIMAL_TEXT = /^-?\d{1,20}(\.\d+)?$/;
const AMOUNT_TEXT = /^\d{1,20}(\.\d+)?$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;
const LANGUAGE_CODE = /^[a-z]{2}$/;
const MONTH_DAY_TEXT = /^\d{2}-\d{2}$/;

/**
 * One parameter row as the form edits it. `valueType` is the stored type, carried through unchanged
 * when this form does not know it (such a row is read-only). `enumList` marks an ENUM whose value is
 * a list. `read` is set for a row prefilled from a stored parameter: its `signature` is the editable
 * fields as read, `value` the stored JSON and `citation` the stored citation, sent back as read while
 * untouched.
 */
export interface ParameterRow {
  key: string;
  valueType: string;
  enumList: boolean;
  valueText: string;
  currency: string;
  sourceCitation: string;
  read: { signature: string; value: string; citation: string } | null;
}

export function isParameterValueType(value: string): value is ParameterValueType {
  return (PARAMETER_VALUE_TYPES as readonly string[]).includes(value);
}

/** Whether the row's stored type is one this form knows; an unknown type's row is read-only. */
export function isReadOnlyRow(row: Pick<ParameterRow, 'valueType'>): boolean {
  return !isParameterValueType(row.valueType);
}

/** The type choice a row shows in its type field. */
export function typeChoiceOf(row: Pick<ParameterRow, 'valueType' | 'enumList'>): TypeChoice {
  if (row.valueType === 'ENUM' && row.enumList) return 'ENUM_LIST';
  return isParameterValueType(row.valueType) ? row.valueType : 'ENUM';
}

/**
 * The fields a type choice sets. A change to or from BOOLEAN clears the value: a yes-or-no answer
 * is no text of another type.
 */
export function applyTypeChoice(
  row: Pick<ParameterRow, 'valueType' | 'enumList' | 'valueText'>,
  choice: TypeChoice,
): Pick<ParameterRow, 'valueType' | 'enumList' | 'valueText'> {
  const valueType = choice === 'ENUM_LIST' ? 'ENUM' : choice;
  const enumList = choice === 'ENUM_LIST';
  const changed = valueType !== row.valueType || enumList !== row.enumList;
  const touchesBoolean = row.valueType === 'BOOLEAN' || valueType === 'BOOLEAN';
  return {
    valueType,
    enumList,
    valueText: changed && touchesBoolean ? '' : row.valueText,
  };
}

/** The signature of the editable fields: a change to any of them stops the row being "as read". */
function signatureOf(row: Pick<ParameterRow, 'valueType' | 'enumList' | 'valueText' | 'currency'>) {
  return JSON.stringify([row.valueType, row.enumList, row.valueText, row.currency]);
}

/** The editable text of a stored value, by its type. A value the form cannot show is its JSON. */
function textOf(valueType: ParameterValueType, value: unknown): { text: string; currency: string } {
  if (valueType === 'MONEY' && isRecord(value)) {
    return {
      // A non-text amount is no amount the form can show: it reads blank, and the row needs an edit.
      text: typeof value.amount === 'string' ? value.amount : '',
      currency: typeof value.currency === 'string' ? value.currency : '',
    };
  }
  if (Array.isArray(value)) {
    return { text: value.map(String).join(', '), currency: '' };
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return { text: String(value), currency: '' };
  }
  return { text: JSON.stringify(value), currency: '' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A row prefilled from a stored parameter, so an untouched row is sent back as it was read. */
export function rowFromParameter(parameter: {
  key: string;
  valueType: string;
  value: unknown;
  sourceCitation: string;
}): ParameterRow {
  const known = isParameterValueType(parameter.valueType);
  const enumList = parameter.valueType === 'ENUM' && Array.isArray(parameter.value);
  const { text, currency } = known
    ? textOf(parameter.valueType as ParameterValueType, parameter.value)
    : { text: JSON.stringify(parameter.value), currency: '' };
  const row: Omit<ParameterRow, 'read'> = {
    key: parameter.key,
    valueType: parameter.valueType,
    enumList,
    valueText: text,
    currency,
    sourceCitation: parameter.sourceCitation,
  };
  return {
    ...row,
    read: {
      signature: signatureOf(row),
      value: JSON.stringify(parameter.value),
      citation: parameter.sourceCitation,
    },
  };
}

/** A blank row for a new parameter. */
export function blankRow(): ParameterRow {
  return {
    key: '',
    valueType: 'DECIMAL',
    enumList: false,
    valueText: '',
    currency: '',
    sourceCitation: '',
    read: null,
  };
}

/** The result of encoding a row's value: the JSON to send, or the message and the field it belongs to. */
export type ValueEncoding =
  { ok: true; value: unknown } | { ok: false; field: 'valueText' | 'currency'; message: string };

function refused(message: string, field: 'valueText' | 'currency' = 'valueText'): ValueEncoding {
  return { ok: false, field, message };
}

function splitList(text: string): string[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** The JSON value a row sends: the value as read when the row is untouched, else its text by type. */
export function encodeValue(row: ParameterRow): ValueEncoding {
  if (row.read !== null && row.read.signature === signatureOf(row)) {
    return { ok: true, value: JSON.parse(row.read.value) as unknown };
  }
  if (!isParameterValueType(row.valueType)) {
    return refused(
      'This value type is not known to the form, so its value cannot be changed here.',
    );
  }
  const text = row.valueText.trim();
  switch (row.valueType) {
    case 'BOOLEAN':
      if (text === 'true') return { ok: true, value: true };
      if (text === 'false') return { ok: true, value: false };
      return refused('Choose yes or no.');
    case 'INTEGER':
      return INTEGER_TEXT.test(text)
        ? { ok: true, value: Number(text) }
        : refused('Give a whole number of up to 15 digits.');
    case 'DECIMAL':
    case 'PERCENT':
      return DECIMAL_TEXT.test(text)
        ? { ok: true, value: text }
        : refused('Give a plain decimal number, such as 12.5.');
    case 'MONEY':
      if (!AMOUNT_TEXT.test(text)) return refused('Give a plain amount, such as 2000000.');
      if (!CURRENCY_CODE.test(row.currency.trim())) {
        return refused('Give a three-letter currency code, such as KES.', 'currency');
      }
      return { ok: true, value: { amount: text, currency: row.currency.trim() } };
    case 'MONTH_DAY':
      return MONTH_DAY_TEXT.test(text)
        ? { ok: true, value: text }
        : refused('Give dd-MM, such as 01-07.');
    case 'LANGUAGE':
      return LANGUAGE_CODE.test(text)
        ? { ok: true, value: text }
        : refused('Give a two-letter code in lower case, such as en.');
    case 'LANGUAGE_LIST': {
      const codes = splitList(text);
      return codes.length > 0 && codes.every((code) => LANGUAGE_CODE.test(code))
        ? { ok: true, value: codes }
        : refused('Give two-letter codes in lower case, separated by commas.');
    }
    case 'CURRENCY':
      return CURRENCY_CODE.test(text)
        ? { ok: true, value: text }
        : refused('Give a three-letter currency code, such as KES.');
    case 'TIMEZONE':
      return text === ''
        ? refused('Give a time zone, such as Africa/Nairobi.')
        : { ok: true, value: text };
    case 'ENUM': {
      if (row.enumList) {
        // A list is an array of distinct members; an empty list is sent as empty (the catalogue decides).
        const members = splitList(text);
        return new Set(members).size === members.length
          ? { ok: true, value: members }
          : refused('Give each member once.');
      }
      if (text.includes(',')) {
        return refused('Choose "Several of a set" to give more than one member.');
      }
      return text === '' ? refused('Give one member of the set.') : { ok: true, value: text };
    }
  }
}

/** The citation as sent: an untouched citation exactly as it was read, else trimmed. */
export function citationToSend(row: Pick<ParameterRow, 'sourceCitation' | 'read'>): string {
  if (row.read !== null && row.sourceCitation === row.read.citation) return row.sourceCitation;
  return row.sourceCitation.trim();
}

/** Code points of a string (the platform counts code points for a summary and a reason). */
export function codePoints(value: string): number {
  return Array.from(value).length;
}

const summarySchema = z
  .string()
  .refine((value) => value.trim() !== '', 'Describe what the version changes.')
  .refine(
    (value) => codePoints(value) <= SUMMARY_MAX,
    `Keep the summary to ${SUMMARY_MAX} characters or fewer.`,
  );

const parameterRowSchema = z.object({
  key: z.string(),
  valueType: z.string(),
  enumList: z.boolean(),
  valueText: z.string(),
  currency: z.string(),
  sourceCitation: z.string(),
  read: z.object({ signature: z.string(), value: z.string(), citation: z.string() }).nullable(),
});

/**
 * The parameter rows: 1 to 100, each with a key, a value its type accepts and a citation; no key may
 * repeat (keys compared trimmed, as the platform reads them). Each refusal names its row and field.
 */
const parametersSchema = z
  .array(parameterRowSchema)
  .min(1, 'Add at least one parameter.')
  .max(PARAMETERS_MAX, `A version holds at most ${PARAMETERS_MAX} parameters.`)
  .superRefine((rows, context) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const key = row.key.trim();
      if (key === '') {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Give the parameter key.',
        });
      } else if (key.length > KEY_MAX) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: `Keep the key to ${KEY_MAX} characters or fewer.`,
        });
      } else if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Another parameter has this key. Keys must be unique.',
        });
      }
      seen.add(key);

      const citation = citationToSend(row);
      if (citation.trim() === '') {
        context.addIssue({
          code: 'custom',
          path: [index, 'sourceCitation'],
          message: 'Give the source the value cites.',
        });
      } else if (citation.length > CITATION_MAX) {
        context.addIssue({
          code: 'custom',
          path: [index, 'sourceCitation'],
          message: `Keep the citation to ${CITATION_MAX} characters or fewer.`,
        });
      }

      if (isReadOnlyRow(row) && row.read !== null) return;
      const encoded = encodeValue(row);
      if (!encoded.ok) {
        context.addIssue({
          code: 'custom',
          path: [index, encoded.field],
          message: encoded.message,
        });
      }
    });
  });

/** The propose form (a new version): its start date, summary and parameters. */
export const proposeFormSchema = z.object({
  effectiveFrom: z
    .string()
    .refine((value) => ISO_DATE.test(value), 'Choose the date the version takes effect.'),
  changeSummary: summarySchema,
  parameters: parametersSchema,
});

/** The amend form: parameters only (the start date and summary belong to the draft). */
export const amendFormSchema = z.object({ parameters: parametersSchema });

export type ProposeFormValues = z.infer<typeof proposeFormSchema>;
export type AmendFormValues = z.infer<typeof amendFormSchema>;

/** The wire parameters of a form's rows: each row's key, type, encoded value and citation. */
export function wireParameters(rows: readonly ParameterRow[]) {
  return rows.map((row) => {
    const encoded = encodeValue(row);
    return {
      parameter_key: row.key.trim(),
      value_type: row.valueType,
      value: encoded.ok ? encoded.value : null,
      source_citation: citationToSend(row),
    };
  });
}

/** A reason for return, withdrawal or rejection: 1 to 500 code points, not only whitespace. */
export const packReasonSchema = z
  .string()
  .trim()
  .min(1, 'Give a reason.')
  .refine(
    (value) => codePoints(value) <= REASON_MAX,
    `Keep the reason to ${REASON_MAX} characters or fewer.`,
  );

/** The Server Action's input for a write: the minted key, the pack and (for a version act) its id. */
const writeBase = {
  idempotencyKey: z.uuid(),
  packId: uuidSchema,
};

/**
 * The wire parameters the form sends as one JSON field, checked again on the server. The stored type
 * is passed through as text: the platform decides which types it knows.
 */
const wireParametersField = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      context.addIssue({ code: 'custom', message: 'The parameters are not readable.' });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(
        z.object({
          parameter_key: z.string().min(1).max(KEY_MAX),
          value_type: z.string().min(1),
          value: z.unknown(),
          source_citation: z.string().min(1).max(CITATION_MAX),
        }),
      )
      .min(1)
      .max(PARAMETERS_MAX),
  );

export const proposeActionSchema = z.object({
  ...writeBase,
  effectiveFrom: z.string().regex(ISO_DATE),
  changeSummary: z
    .string()
    .refine((value) => value.trim() !== '', 'Describe what the version changes.'),
  parameters: wireParametersField,
});

export const amendActionSchema = z.object({
  ...writeBase,
  versionId: uuidSchema,
  parameters: wireParametersField,
});

export const versionActSchema = z.object({
  ...writeBase,
  versionId: uuidSchema,
});

export const versionReasonActSchema = versionActSchema.extend({
  reason: packReasonSchema,
});

/** The propose body: the start as `dd-MM-yyyy`, the summary and the parameters. */
export function proposeBody(input: {
  effectiveFrom: string;
  changeSummary: string;
  parameters: unknown;
}) {
  return {
    effective_from: toWireDate(input.effectiveFrom),
    change_summary: input.changeSummary,
    parameters: input.parameters,
  };
}

/** A version's `dd-MM-yyyy` start as the form's ISO date (`yyyy-MM-dd`). */
export function wireToIsoDate(value: string): string {
  return value.split('-').reverse().join('-');
}
