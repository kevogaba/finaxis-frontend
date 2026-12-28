import 'server-only';
import { cache } from 'react';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { load, type Loaded } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SelectOption } from '@/lib/countries';
import { formatBusinessDate } from '@/lib/format';
import type { SettlementAccount } from '../accounts/settlement-account-contract';
import { getAccount, listAccounts } from '../accounts/settlement-account-service';
import {
  CASH_TRANSFER_REQUEST,
  viewsSettlementAccounts,
  viewsStatements,
} from '../payments-permissions';
import { listStatementLines, listStatements } from '../statements/statement-service';
import type { Till } from '../tills/till-contract';
import { formatCash } from '../tills/till-rules';
import { getTill, listTills } from '../tills/till-service';
import { movementPageSchema, movementSchema, type MovementEnd } from './movement-contract';
import { endValue } from './movement-form';
import { MOVEMENTS_API, movementsApi, type MovementQuery } from './movement-query';
import type { Place } from './movement-rules';

/** One page of movements, the newest first. `today` is the business date. */
export const listMovements = (query: MovementQuery, today: string | null) =>
  apiGet(movementsApi(query, today), movementPageSchema);

export const getMovement = cache(async (movementId: string) => {
  return await apiGet(`${MOVEMENTS_API}/${uuidSchema.parse(movementId)}`, movementSchema);
});

const UNSEEN = { VAULT: 'A vault you can’t view', ACCOUNT: 'A bank account or float' } as const;

/** What the ends of some movements are: one read each, at most two a row (PG-7). One this person can't
 * view, or whose read failed, has no branch. */
export async function readPlaces(
  movements: readonly { from: MovementEnd; to: MovementEnd }[],
  holder: PermissionHolder,
): Promise<(end: MovementEnd) => Place> {
  const ends = new Map(
    movements.flatMap(({ from, to }) => [from, to]).map((end) => [endValue(end), end]),
  );
  const places = new Map<string, Place>();
  await Promise.all(
    [...ends.values()].map(async (end) => {
      if (end.kind === 'ACCOUNT' && !viewsSettlementAccounts(holder)) return;
      const read = await load<{ name: string; branchId: string }>(
        end.kind === 'VAULT' ? getTill(end.id) : getAccount(end.id),
      );
      if (read.ok) {
        const { name, branchId } = read.value;
        places.set(endValue(end), { ...end, name, branchId });
      }
    }),
  );
  return (end) => places.get(endValue(end)) ?? { ...end, name: UNSEEN[end.kind], branchId: null };
}

const READ = 100;

export interface EndChoices {
  /** Where the reader may take money from. */
  from: SelectOption[];
  to: SelectOption[];
  /** What each vault holds, by its value. */
  held: Record<string, string>;
  currencyCode: string;
  truncated: boolean;
}

/** The vaults in use, and the accounts in use that money moves through. Money in a cheque clearing
 * account moves by itself once the cheque clears. `null` when they can't be read. */
export async function endChoices(
  holder: PermissionHolder,
  branchLabel: (branchId: string) => string,
): Promise<EndChoices | null> {
  const [tills, accounts] = await Promise.all([
    load(listTills({ status: 'ACTIVE', page: 0, size: READ })),
    load(listAccounts({ status: 'APPROVED', page: 0, size: READ })),
  ]);
  if (!tills.ok || !accounts.ok) return null;
  const vaults: Till[] = tills.value.items.filter(({ kind }) => kind === 'VAULT');
  const usable: SettlementAccount[] = accounts.value.items.filter(
    ({ kind }) => kind !== 'CHEQUE_CLEARING',
  );
  const places = [
    ...vaults.map(({ id, name, branchId, currencyCode, cashBalance }) => ({
      ...{ value: endValue({ kind: 'VAULT', id }), branchId, currencyCode, held: cashBalance },
      label: `${name} · ${branchLabel(branchId)} · holds ${formatCash(cashBalance, currencyCode)}`,
    })),
    ...usable.map(({ id, name, branchId, currencyCode }) => ({
      ...{ value: endValue({ kind: 'ACCOUNT', id }), branchId, currencyCode, held: null },
      label: `${name} · ${branchLabel(branchId)}`,
    })),
  ];
  const option = ({ value, label }: SelectOption) => ({ value, label });
  return {
    from: places
      .filter(({ branchId }) => canActAtBranch(holder, CASH_TRANSFER_REQUEST, branchId))
      .map(option),
    to: places.map(option),
    held: Object.fromEntries(
      places.flatMap(({ value, held }) => (held === null ? [] : [[value, held] as const])),
    ),
    currencyCode: places[0]?.currencyCode ?? '',
    truncated: tills.value.page.totalItems > READ || accounts.value.page.totalItems > READ,
  };
}

/** The statements looked through for money that arrived, and the open lines of each. */
export const STATEMENTS_READ = 10;
const LINES_READ = 100;

/** The lines that may show this money: of the account's newest statements, coming in, of the same
 * amount and explained by nothing yet. `null` where the reader can't read statements. */
export async function arrivalsOf(
  accountId: string,
  amount: string,
  holder: PermissionHolder,
): Promise<Loaded<SelectOption[]> | null> {
  if (!viewsStatements(holder)) return null;
  const statements = await load(listStatements({ accountId, page: 0, size: STATEMENTS_READ }));
  if (!statements.ok) return statements;
  // One statement that can't be read may be the one that shows it, so then nothing is said.
  const pages = await load(
    Promise.all(
      statements.value.items
        .filter(({ status }) => status === 'PARSED' || status === 'MATCHED')
        .map(({ id }) =>
          listStatementLines(id, { result: 'UNMATCHED', page: 0, size: LINES_READ }),
        ),
    ),
  );
  if (!pages.ok) return pages;
  const value = pages.value
    .flatMap(({ items }) => items)
    .filter((line) => line.direction === 'IN' && compareAmounts(line.amount, amount) === 0)
    .map(({ id, bookedOn, details, reference }) => ({
      value: id,
      label: [formatBusinessDate(bookedOn, 'short'), details, reference]
        .filter(Boolean)
        .join(' · '),
    }));
  return { ok: true, value };
}
