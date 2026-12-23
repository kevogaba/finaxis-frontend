/**
 * The row problems of an opening-balance refusal. The platform sends them only as text in the
 * problem's `detail` (`OpeningProblemDetail.of`): `Row 4: account_unknown. Row 9: rate_invalid.`,
 * at most twenty rows, then ` and 5 more.`. This reads that text strictly into numbers and known
 * codes; the text itself goes no further, so no backend sentence can reach a page.
 */

/** The only problem codes whose `detail` is read. */
export const ROW_PROBLEM_REFUSALS: readonly string[] = [
  'accounting.opening_import_invalid',
  'accounting.opening_lines_invalid',
];

/** `OpeningLineCodes` and `OpeningCsvParser`: every rule a row can break. */
export const ROW_PROBLEM_CODES = [
  'header_invalid',
  'quote_not_supported',
  'column_count',
  'direction_invalid',
  'number_invalid',
  'account_unknown',
  'account_not_postable',
  'account_restricted',
  'branch_unknown',
  'currency_mismatch',
  'amount_invalid',
  'rate_invalid',
  'rounds_to_zero',
  'duplicate_account',
] as const;

export type RowProblemCode = (typeof ROW_PROBLEM_CODES)[number];

export interface RowProblems {
  rows: readonly { row: number; code: RowProblemCode }[];
  /** Rows with a problem beyond the ones named. */
  more: number;
}

const WHOLE = /^Row \d{1,9}: [a-z_]+\.(?: Row \d{1,9}: [a-z_]+\.)*(?: and (\d{1,9}) more\.)?$/;

const isKnownCode = (code: string | undefined): code is RowProblemCode =>
  (ROW_PROBLEM_CODES as readonly (string | undefined)[]).includes(code);

/** The rows and codes in `detail`, or `null` when any of it isn't exactly the known form. */
export function parseRowProblems(detail: unknown): RowProblems | null {
  // Twenty rows and the longest code are far under this; anything longer isn't the known form.
  if (typeof detail !== 'string' || detail.length > 2000) return null;
  const whole = WHOLE.exec(detail);
  if (!whole) return null;
  const rows: { row: number; code: RowProblemCode }[] = [];
  for (const [, row, code] of detail.matchAll(/Row (\d+): ([a-z_]+)\./g)) {
    if (!isKnownCode(code)) return null;
    rows.push({ row: Number(row), code });
  }
  return { rows, more: Number(whole[1] ?? '0') };
}
