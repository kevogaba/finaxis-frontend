import { daysInclusive, fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { StatementDates } from './classified-contract';
import type { StatementSectionLine } from './components/statement-section-table';

/** The URL key and the platform's parameter: the same statement a year earlier beside this one. */
export const COMPARATIVE = 'comparative';

const ZERO = '0';

/**
 * This year's lines beside those a year earlier, one per account in code order. The platform leaves
 * out an account with no figure, so an account of one year only is zero in the other.
 */
export function joinComparativeLines(
  current: readonly StatementSectionLine[],
  earlier: readonly StatementSectionLine[],
): StatementSectionLine[] {
  const earlierById = new Map(earlier.map((line) => [line.accountId, line]));
  const currentIds = new Set(current.map((line) => line.accountId));
  const both = current.map((line) => {
    const match = earlierById.get(line.accountId);
    return {
      ...line,
      comparativeAmount: match?.amount ?? ZERO,
      ...(line.ownCurrency === undefined
        ? {}
        : {
            ownCurrency: {
              ...line.ownCurrency,
              comparative: match?.ownCurrency?.amount ?? ZERO,
            },
          }),
    };
  });
  const earlierOnly = earlier
    .filter((line) => !currentIds.has(line.accountId))
    .map((line) => ({
      ...line,
      amount: ZERO,
      comparativeAmount: line.amount,
      ...(line.ownCurrency === undefined
        ? {}
        : {
            ownCurrency: {
              code: line.ownCurrency.code,
              amount: ZERO,
              comparative: line.ownCurrency.amount,
            },
          }),
    }));
  return [...both, ...earlierOnly].sort((a, b) => {
    if (a.accountCode === b.accountCode) return 0;
    return a.accountCode < b.accountCode ? -1 : 1;
  });
}

/** A window's dates, as a column heading. */
export function spanLabel(fromDate: string, toDate: string): string {
  return `${formatBusinessDate(fromDate, 'short')} to ${formatBusinessDate(toDate, 'short')}`;
}

/**
 * The earlier window's dates. The platform sends its start after its end when no day of the window
 * has a match a year earlier (29 February alone).
 */
export function comparativeSpanLabel(fromDate: string, toDate: string): string {
  return daysInclusive(fromWireDate(fromDate), fromWireDate(toDate)) < 1
    ? 'A year earlier (no matching day)'
    : spanLabel(fromDate, toDate);
}

/**
 * What the opening balances do to a window: they are its starting position, so its movements start the
 * day after, or there are none. `null` when they fall before it, or when none are known.
 */
export function coverageNote({
  fromDate,
  toDate,
  coversFrom,
  booksOpenedOn,
}: Pick<StatementDates, 'fromDate' | 'toDate' | 'coversFrom' | 'booksOpenedOn'>): string | null {
  if (booksOpenedOn === null || coversFrom === fromDate) return null;
  if (daysInclusive(fromWireDate(fromDate), fromWireDate(toDate)) < 1) return null;
  const opened = `Your books opened on ${formatBusinessDate(booksOpenedOn, 'short')}`;
  const span = spanLabel(fromDate, toDate);
  return coversFrom === null
    ? `${opened}, so there are no movements for ${span}.`
    : `${opened}, so the movements for ${span} start on ${formatBusinessDate(coversFrom, 'short')}.`;
}
