import { isBalanced, subtractAmounts, sumAmounts } from '@/lib/accounting/money';

/** The amounts of one line that the balance check reads (a subset of a manual journal line). */
export interface LineAmounts {
  side: string;
  amount: string;
  currencyCode: string;
  functionalAmount?: string | null;
}

/**
 * A line's amount in the functional currency (R10): its functional amount when one is given, else
 * its own amount when it is already in the functional currency, else unknown (`null`).
 */
export function lineFunctionalAmount(
  line: LineAmounts,
  functionalCurrency: string | null,
): string | null {
  if (line.functionalAmount !== undefined && line.functionalAmount !== null) {
    return line.functionalAmount;
  }
  if (functionalCurrency !== null && line.currencyCode === functionalCurrency) {
    return line.amount;
  }
  return null;
}

export interface JournalTotals {
  /** `null` when a debit line's functional amount is unknown. */
  debit: string | null;
  /** `null` when a credit line's functional amount is unknown. */
  credit: string | null;
  /** Debit minus credit; `null` while either total is unknown. */
  difference: string | null;
  /** `null` (not `false`) while any line is unknown: the server checks a draft only when all are known. */
  balanced: boolean | null;
}

/**
 * The client's mirror of the platform's balance check: each side's functional amounts summed
 * exactly (BigInt, `lib/accounting/money.ts`). Never `Number`.
 */
export function journalTotals(
  lines: readonly LineAmounts[],
  functionalCurrency: string | null,
): JournalTotals {
  const debits: string[] = [];
  const credits: string[] = [];
  let debitUnknown = false;
  let creditUnknown = false;

  for (const line of lines) {
    const functional = lineFunctionalAmount(line, functionalCurrency);
    if (line.side === 'DEBIT') {
      if (functional === null) debitUnknown = true;
      else debits.push(functional);
    } else if (line.side === 'CREDIT') {
      if (functional === null) creditUnknown = true;
      else credits.push(functional);
    }
  }

  const debit = debitUnknown ? null : sumAmounts(debits);
  const credit = creditUnknown ? null : sumAmounts(credits);
  if (debit === null || credit === null) {
    return { debit, credit, difference: null, balanced: null };
  }
  return {
    debit,
    credit,
    difference: subtractAmounts(debit, credit),
    balanced: isBalanced(debits, credits),
  };
}
