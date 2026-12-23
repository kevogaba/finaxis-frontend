import { randomUUID } from 'node:crypto';
import {
  atStorageScale,
  entriesOf,
  GREENFIELD_FUNCTIONAL_CURRENCY,
  nextEntryNumber,
  wireOfIso,
} from './ledger.mts';
import { chartOf } from './routes/gl-accounts.mts';
import { ensureManualJournalsSeeded } from './routes/manual-journals.mts';
import type { FakeFiscalPeriod, FakeFiscalYear, FakeJournalLine, RunState } from './state.mts';

/**
 * The year-end close (`YearEndClosePlanner`, completion contract section 3): one plan, read by the
 * preview and posted by the close of a year's last period. Per branch scope it clears every income and
 * expense account whose balance at the year's end is not zero, with one retained-earnings line when the
 * scope's net is not zero. A scope with nothing to clear is left out, so after a close the plan is empty,
 * and a re-close posts only the difference.
 *
 * Not modelled: the 2,000-account limit of one scope (`accounting.year_end_close_scope_too_large`).
 */

const TEN6 = BigInt(1000000);
const ZERO = BigInt(0);

/** A storage-scale decimal string as units of 10^-6. */
const unitsOf = (value: string): bigint => BigInt(atStorageScale(value).replace('.', ''));

const textOf = (units: bigint): string => {
  const size = units < ZERO ? -units : units;
  const digits = `${String(size / TEN6)}.${String(size % TEN6).padStart(6, '0')}`;
  return units < ZERO ? `-${digits}` : digits;
};

/** The active account that holds RETAINED_EARNINGS, if the tenant has one. */
export const retainedEarningsOf = (state: RunState) =>
  chartOf(state).find(
    (account) => account.designation === 'RETAINED_EARNINGS' && account.status === 'ACTIVE',
  );

interface ScopePlan {
  branchId: string | null;
  /** Debits less credits per account, in units; never zero. */
  balances: { accountId: string; signed: bigint }[];
  /** Credits less debits: a profit is positive. */
  net: bigint;
}

function planOf(state: RunState, year: FakeFiscalYear): ScopePlan[] {
  ensureManualJournalsSeeded(state);
  const cleared = new Set(
    chartOf(state)
      .filter((account) => account.accountClass === 'INCOME' || account.accountClass === 'EXPENSE')
      .map((account) => account.id),
  );
  const scopes = new Map<string | null, Map<string, bigint>>();
  for (const entry of entriesOf(state)) {
    if (entry.postingDate > year.endDate) continue;
    for (const line of entry.lines) {
      if (!cleared.has(line.accountId)) continue;
      const balances = scopes.get(entry.branchId) ?? new Map<string, bigint>();
      const amount = unitsOf(line.functionalAmount);
      const signed = line.side === 'DEBIT' ? amount : -amount;
      balances.set(line.accountId, (balances.get(line.accountId) ?? ZERO) + signed);
      scopes.set(entry.branchId, balances);
    }
  }
  return [...scopes]
    .map(([branchId, balances]) => {
      const open = [...balances]
        .filter(([, signed]) => signed !== ZERO)
        .map(([accountId, signed]) => ({ accountId, signed }));
      return {
        branchId,
        balances: open,
        net: -open.reduce((total, balance) => total + balance.signed, ZERO),
      };
    })
    .filter((scope) => scope.balances.length > 0)
    .sort((a, b) => (a.branchId ?? '').localeCompare(b.branchId ?? ''));
}

/** `YearEndClosePreviewResponse`. The scopes come head office (`null`) first, then by branch id. */
export const closePreviewWire = (state: RunState, year: FakeFiscalYear) => ({
  fiscal_year_id: year.id,
  as_of: wireOfIso(year.endDate),
  functional_currency_code: GREENFIELD_FUNCTIONAL_CURRENCY,
  retained_earnings_designated: retainedEarningsOf(state) !== undefined,
  scopes: planOf(state, year).map((scope) => ({
    branch_id: scope.branchId,
    accounts_cleared: scope.balances.length,
    net_earnings: textOf(scope.net),
    retained_earnings_side: scope.net === ZERO ? null : scope.net > ZERO ? 'CREDIT' : 'DEBIT',
  })),
});

/** Posts the plan: one `CLOSING` journal per scope, dated the year's last day. */
export function postYearEndClose(
  state: RunState,
  year: FakeFiscalYear,
  period: FakeFiscalPeriod,
  actorId: string,
  businessDateIso: string,
): void {
  const retained = retainedEarningsOf(state);
  if (retained === undefined) throw new Error('checked by the close: no retained earnings account');
  const lineOf = (accountId: string, signed: bigint): FakeJournalLine => {
    const amount = textOf(signed < ZERO ? -signed : signed);
    return {
      accountId,
      side: signed > ZERO ? 'DEBIT' : 'CREDIT',
      amount,
      currencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
      functionalAmount: amount,
      functionalPerUnitRate: '1.0000000000',
      narrative: null,
      subledgerReference: null,
      sourceModule: 'accounting',
    };
  };
  for (const scope of planOf(state, year)) {
    entriesOf(state).push({
      id: randomUUID(),
      entryNumber: nextEntryNumber(state),
      entryType: 'CLOSING',
      branchId: scope.branchId,
      fiscalPeriodId: period.id,
      postingDate: year.endDate,
      businessDate: businessDateIso,
      currencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
      functionalCurrencyCode: GREENFIELD_FUNCTIONAL_CURRENCY,
      narrative: `Year-end close as of ${year.endDate}`,
      reversesJournalEntryId: null,
      postedAt: new Date().toISOString(),
      postedBy: actorId,
      preparedBy: null,
      lines: [
        ...scope.balances.map((balance) => lineOf(balance.accountId, -balance.signed)),
        ...(scope.net === ZERO ? [] : [lineOf(retained.id, -scope.net)]),
      ],
      request: {
        id: randomUUID(),
        sourceModule: 'accounting',
        sourceEntityType: 'FISCAL_YEAR',
        sourceEntityId: year.id,
        sourceReference: `fiscal-year-close:${year.id}:${scope.branchId ?? 'head-office'}:1`,
        eventCode: 'FISCAL_YEAR_CLOSE',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    });
  }
}
