'use server';

import { unstable_rethrow } from 'next/navigation';
import type { DepositFamily } from '../families';
import type { DepositStatement } from './deposit-account-contract';
import { getDepositStatement } from './deposit-account-service';

const PAGE = 100;
/** Ten reads at most; a longer statement is printed in parts. */
const MAX_PAGES = 10;

export type WholeStatement =
  { kind: 'ready'; statement: DepositStatement } | { kind: 'too-long' } | { kind: 'unavailable' };

/**
 * Every line between two dates, for paper: a printed page must not stop where the screen's does. It
 * only reads, so like the packs' lookup it answers a failure instead of redirecting.
 */
export async function readWholeStatement(
  family: DepositFamily,
  accountId: string,
  from: string,
  to: string,
): Promise<WholeStatement> {
  try {
    const first = await getDepositStatement(family, accountId, {
      from,
      to,
      cursor: null,
      size: PAGE,
    });
    const lines = [...first.lines];
    let last = first;
    for (let page = 1; last.nextCursor !== null; page += 1) {
      if (page === MAX_PAGES) return { kind: 'too-long' };
      last = await getDepositStatement(family, accountId, {
        from,
        to,
        cursor: last.nextCursor,
        size: PAGE,
      });
      lines.push(...last.lines);
    }
    return {
      kind: 'ready',
      statement: { ...last, openingBalance: first.openingBalance, lines },
    };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: 'unavailable' };
  }
}
