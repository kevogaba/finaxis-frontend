import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { toWireDate } from '@/lib/accounting/wire-date';
import { load, type Loaded } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { shortId } from '@/lib/format';
import { accountPath } from '../accounts/settlement-account-rules';
import { daysLate, differencePath, PROBLEM_LABELS } from '../differences/difference-rules';
import { getDifference } from '../differences/difference-service';
import { viewsReceipts, viewsStatements } from '../payments-permissions';
import { LAST_DAY } from '../receipts/receive-form';
import type { KnownAccounts } from '../statements/statement-service';
import { formatCash } from '../tills/till-rules';
import { itemPath } from '../unidentified/unidentified-rules';
import { getItem } from '../unidentified/unidentified-service';
import { carriedPageSchema, type Carried, type CarriedSubject } from './carry-contract';
import { CARRIED_API } from './carry-rules';

/** One page of what stayed open when a day ended, the latest first. */
export const listCarried = (query: { business_date?: string; page: number; size: number }) =>
  apiGet(`${CARRIED_API}${toQueryString(query)}`, carriedPageSchema);

/** What was left open today, at most 100, for a reader of statements. `today` is `yyyy-mm-dd`. */
export async function carriedToday(today: string): Promise<Loaded<Carried[]>> {
  const read = await load(listCarried({ business_date: toWireDate(today), page: 0, size: 100 }));
  return read.ok ? { ok: true, value: read.value.items } : read;
}

/** How late something is, and what was left open today where it may hold the day; `left` is `null` where it
 * doesn't, or the reader may not know, and a failed read stays one. */
export async function holdOnDay(
  record: { open: boolean; settleBy: string | null },
  today: Loaded<string>,
  holder: PermissionHolder,
): Promise<{ late: number; left: Loaded<Carried[]> | null }> {
  const late = daysLate(record, today.ok ? today.value : LAST_DAY);
  if (!viewsStatements(holder) || !record.open || record.settleBy === null) {
    return { late, left: null };
  }
  if (!today.ok) return { late, left: today };
  return { late, left: late > 0 ? await carriedToday(today.value) : null };
}

/** What was left open, as a person knows it; without `href` when the reader can't open it. */
export interface NamedSubject {
  name: string;
  href?: string;
}

/** The platform names nothing, so each subject of a page is read once. */
export async function nameSubject(
  { kind, id }: CarriedSubject,
  holder: PermissionHolder,
  accounts: KnownAccounts,
): Promise<NamedSubject> {
  if (kind === 'STATEMENT') {
    const known = accounts.items.some((account) => account.id === id);
    return {
      name: `Statement of ${accounts.name(id)}`,
      href: known ? accountPath(id) : undefined,
    };
  }
  if (kind === 'DIFFERENCE') {
    const read = await load(getDifference(id));
    return {
      name: read.ok ? PROBLEM_LABELS[read.value.difference.problem] : `Difference ${shortId(id)}`,
      href: differencePath(id),
    };
  }
  const read = viewsReceipts(holder) ? await load(getItem(id)) : null;
  return read?.ok
    ? {
        name: `${formatCash(read.value.item.amount, read.value.item.currencyCode)} nobody recognises`,
        href: itemPath(id),
      }
    : { name: 'Unidentified money' };
}
