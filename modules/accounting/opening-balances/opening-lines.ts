import {
  absoluteAmount,
  compareAmounts,
  convertAmount,
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  subtractAmounts,
  sumAmounts,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import type { OpeningLine } from './opening-contract';

/** The table editor's own model of a batch's lines, and its arithmetic. Client-safe, no React. */

export interface EditorLine {
  /** Stable while the line is being edited; line numbers are positions and move. */
  key: string;
  /** `null` is the head office. */
  branchId: string | null;
  /** `''` until an account is chosen. */
  accountId: string;
  /** The account's own currency; `''` until an account is chosen. */
  currency: string;
  side: 'DEBIT' | 'CREDIT';
  amount: string;
  /** Functional units per one unit; only a foreign line uses it. */
  rate: string;
  /** Not editable here; kept so that a save doesn't drop it. */
  subledgerItemCount: number | null;
}

export type EditorField = 'account' | 'amount' | 'rate';
export type LineProblems = Partial<Record<EditorField, string>>;

/** The platform's own patterns (`OpeningBalanceApiDtos.kt`). */
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const RATE = /^\d{1,10}(\.\d{1,10})?$/;

export function editorLinesFrom(
  lines: readonly OpeningLine[],
  functionalCurrency: string,
): EditorLine[] {
  return lines.map((line) => ({
    key: `line-${String(line.lineNumber)}`,
    branchId: line.branchId,
    accountId: line.accountId,
    currency: line.currency,
    side: line.side,
    amount: line.amount,
    rate: line.currency === functionalCurrency ? '' : line.exchangeRate,
    subledgerItemCount: line.subledgerItemCount,
  }));
}

export function blankLine(key: string): EditorLine {
  return {
    key,
    branchId: null,
    accountId: '',
    currency: '',
    side: 'DEBIT',
    amount: '',
    rate: '',
    subledgerItemCount: null,
  };
}

export function isForeignLine(line: EditorLine, functionalCurrency: string): boolean {
  return line.currency !== '' && line.currency !== functionalCurrency;
}

/** The line's value in the functional currency, or `null` while its figures aren't complete. */
export function lineFunctionalAmount(line: EditorLine, functionalCurrency: string): string | null {
  const amount = line.amount.trim();
  if (line.currency === '' || !AMOUNT.test(amount)) return null;
  if (!isForeignLine(line, functionalCurrency)) return amount;
  const rate = line.rate.trim();
  return RATE.test(rate) ? convertAmount(amount, rate, functionalCurrency) : null;
}

export interface EditorTotals {
  debit: string;
  credit: string;
  /** How far apart the sides are, and which one is larger (`null` when they're equal). */
  difference: string;
  larger: 'DEBIT' | 'CREDIT' | null;
  /** Lines left out of the totals because their account, amount or rate is missing or unreadable. */
  incomplete: number;
}

export function editorTotals(
  lines: readonly EditorLine[],
  functionalCurrency: string,
): EditorTotals {
  const sides: Record<EditorLine['side'], string[]> = { DEBIT: [], CREDIT: [] };
  let incomplete = 0;
  for (const line of lines) {
    const value = lineFunctionalAmount(line, functionalCurrency);
    if (value === null) incomplete += 1;
    else sides[line.side].push(value);
  }
  const debit = sumAmounts(sides.DEBIT);
  const credit = sumAmounts(sides.CREDIT);
  const order = compareAmounts(debit, credit);
  return {
    debit,
    credit,
    difference: absoluteAmount(subtractAmounts(debit, credit)),
    larger: order === 0 ? null : order === 1 ? 'DEBIT' : 'CREDIT',
    incomplete,
  };
}

function amountProblem(line: EditorLine): string | null {
  const amount = line.amount.trim();
  if (amount === '') return 'Enter an amount.';
  if (!AMOUNT.test(amount)) return 'Use digits and a point only, for example 1500.00.';
  if (!isPositiveAmount(amount)) return 'The amount must be above zero.';
  if (line.currency === '') return null;
  const digits = currencyFractionDigits(line.currency);
  if (fractionDigitsOf(trimTrailingZeros(amount)) <= digits) return null;
  return digits === 0
    ? `${line.currency} takes no decimal places.`
    : `${line.currency} takes at most ${String(digits)} decimal places.`;
}

function rateProblem(line: EditorLine): string | null {
  const rate = line.rate.trim();
  if (rate === '') return 'Enter the exchange rate.';
  if (!RATE.test(rate)) return 'Use digits and a point only, with at most 10 decimal places.';
  return isPositiveAmount(rate) ? null : 'The rate must be above zero.';
}

/** The problems the editor can see for itself, by line key. The platform remains the validator. */
export function editorProblems(
  lines: readonly EditorLine[],
  functionalCurrency: string,
): ReadonlyMap<string, LineProblems> {
  const problems = new Map<string, LineProblems>();
  const taken = new Map<string, number>();
  lines.forEach((line, index) => {
    const found: LineProblems = {};
    if (line.accountId === '') {
      found.account = 'Choose an account.';
    } else {
      const place = `${line.accountId}|${line.branchId ?? ''}`;
      const first = taken.get(place);
      if (first === undefined) taken.set(place, index + 1);
      else {
        found.account = `Line ${String(first)} already has this account and branch. Combine them.`;
      }
    }
    const amount = amountProblem(line);
    if (amount !== null) found.amount = amount;
    if (isForeignLine(line, functionalCurrency)) {
      const rate = rateProblem(line);
      if (rate !== null) found.rate = rate;
    }
    if (Object.keys(found).length > 0) problems.set(line.key, found);
  });
  return problems;
}

/** One line as `PUT /lines` takes it; blank optional fields are left out. */
export interface OpeningLineInput {
  branch_id?: string;
  account_id: string;
  currency: string;
  side: 'DEBIT' | 'CREDIT';
  amount: string;
  exchange_rate?: string;
  subledger_item_count?: number;
}

export function lineInputs(
  lines: readonly EditorLine[],
  functionalCurrency: string,
): OpeningLineInput[] {
  return lines.map((line) => ({
    ...(line.branchId === null ? {} : { branch_id: line.branchId }),
    account_id: line.accountId,
    currency: line.currency,
    side: line.side,
    amount: line.amount.trim(),
    ...(isForeignLine(line, functionalCurrency) ? { exchange_rate: line.rate.trim() } : {}),
    ...(line.subledgerItemCount === null ? {} : { subledger_item_count: line.subledgerItemCount }),
  }));
}
