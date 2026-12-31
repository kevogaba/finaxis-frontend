'use server';

import { unstable_rethrow } from 'next/navigation';
import { UUID_PATTERN } from '@/lib/api/wire';
import { FAMILIES, type DepositFamily } from '../families';
import type { DepositStatement } from './deposit-account-contract';
import { getDepositStatement } from './deposit-account-service';

const PAGE = 100;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Ten reads at most; a longer statement is printed in parts. */
const MAX_PAGES = 10;

export type WholeStatement =
  { kind: 'ready'; statement: DepositStatement } | { kind: 'too-long' } | { kind: 'unavailable' };

/**
 * Every line between two dates, for paper: a printed page must not stop where the screen's does. It
 * only reads, so like the packs' lookup it answers a failure instead of redirecting. What the browser sent
 * is checked before any of it goes into an address: anybody signed in can call this with anything.
 */
export async function readWholeStatement(
  family: DepositFamily,
  accountId: string,
  from: string,
  to: string,
): Promise<WholeStatement> {
  if (!FAMILIES.includes(family) || !UUID_PATTERN.test(accountId)) return { kind: 'unavailable' };
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to)) return { kind: 'unavailable' };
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
