'use server';

import { unstable_rethrow } from 'next/navigation';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { LoanStatement } from './loan-contract';
import { getLoanStatement } from './loan-service';

const PAGE = 100;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Ten reads at most; a longer statement is printed in parts. */
const MAX_PAGES = 10;

export type WholeLoanStatement =
  { kind: 'ready'; statement: LoanStatement } | { kind: 'too-long' } | { kind: 'unavailable' };

/**
 * Every line between two dates, for paper, as the deposits' `readWholeStatement`: it only reads, and
 * what the browser sent is checked before any of it goes into an address.
 */
export async function readWholeLoanStatement(
  loanId: string,
  from: string,
  to: string,
): Promise<WholeLoanStatement> {
  if (!UUID_PATTERN.test(loanId) || !ISO_DATE.test(from) || !ISO_DATE.test(to)) {
    return { kind: 'unavailable' };
  }
  try {
    const first = await getLoanStatement(loanId, { from, to, cursor: null, size: PAGE });
    const lines = [...first.lines];
    let last = first;
    for (let page = 1; last.nextCursor !== null; page += 1) {
      if (page === MAX_PAGES) return { kind: 'too-long' };
      last = await getLoanStatement(loanId, { from, to, cursor: last.nextCursor, size: PAGE });
      lines.push(...last.lines);
    }
    return { kind: 'ready', statement: { ...last, openingBalance: first.openingBalance, lines } };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: 'unavailable' };
  }
}
