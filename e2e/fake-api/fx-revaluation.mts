import { randomUUID } from 'node:crypto';
import { atStorageScale, entriesOf, nextEntryNumber } from './ledger.mts';
import { chartOf } from './routes/gl-accounts.mts';
import { ensureManualJournalsSeeded } from './routes/manual-journals.mts';
import type {
  FakeFiscalPeriod,
  FakeJournalLine,
  FakeRevaluationLine,
  FakeRevaluationRun,
  RunState,
} from './state.mts';

/**
 * The period-end FX revaluation (`FxRevaluationPlanner`, `FxRevaluationService`): one plan, read by the
 * preview and posted by a run. One line for each monetary foreign-currency account and branch that has a
 * balance on the period's last day, restated at the APPROVED CLOSING rate dated exactly that day.
 *
 * Every currency the fake knows has two minor-unit digits, so the target is rounded half-even to cents.
 */

const ZERO = BigInt(0);
const TEN10 = BigInt(10) ** BigInt(10);
/** Amount units are 10^-6 and cents 10^-2. */
const UNITS_PER_CENT = BigInt(10000);

const amountUnits = (value: string): bigint => BigInt(atStorageScale(value).replace('.', ''));
const absolute = (value: bigint) => (value < ZERO ? -value : value);
function amountText(units: bigint): string {
  const digits = absolute(units).toString().padStart(7, '0');
  return `${units < ZERO ? '-' : ''}${digits.slice(0, -6)}.${digits.slice(-6)}`;
}
function rateUnits(rate: string): bigint {
  const [whole = '0', fraction = ''] = rate.split('.');
  return BigInt(`${whole}${fraction.padEnd(10, '0')}`);
}

/** `foreign x rate`, half-even to cents, as amount units. */
function targetOf(foreign: bigint, rate: string): bigint {
  const divisor = TEN10 * UNITS_PER_CENT;
  const product = absolute(foreign) * rateUnits(rate);
  const cents = product / divisor;
  const twice = (product % divisor) * BigInt(2);
  const up = twice > divisor || (twice === divisor && cents % BigInt(2) === BigInt(1));
  const target = (up ? cents + BigInt(1) : cents) * UNITS_PER_CENT;
  return foreign < ZERO ? -target : target;
}

export interface PlanLine {
  accountId: string;
  accountCode: string;
  branchId: string | null;
  currencyCode: string;
  foreign: bigint;
  functional: bigint;
  /** Null when the currency has no approved closing rate on that day. */
  rate: string | null;
  target: bigint | null;
}

export const adjustmentOf = (line: PlanLine): bigint | null =>
  line.target === null ? null : line.target - line.functional;

export function revaluationPlan(
  state: RunState,
  period: FakeFiscalPeriod,
  functionalCurrency: string,
): PlanLine[] {
  ensureManualJournalsSeeded(state);
  const accounts = chartOf(state).filter(
    (account) =>
      account.isMonetary &&
      account.currencyCode !== functionalCurrency &&
      (account.status === 'ACTIVE' || account.status === 'INACTIVE'),
  );
  const rateFor = (currency: string) =>
    (state.exchangeRates ?? []).find(
      (rate) =>
        rate.status === 'APPROVED' &&
        rate.rateType === 'CLOSING' &&
        rate.currencyCode === currency &&
        rate.rateDate === period.endDate,
    )?.rate ?? null;
  return accounts
    .flatMap((account): PlanLine[] => {
      const scopes = new Map<string | null, { foreign: bigint; functional: bigint }>();
      for (const entry of entriesOf(state)) {
        if (entry.postingDate > period.endDate) continue;
        for (const line of entry.lines) {
          if (line.accountId !== account.id) continue;
          const sign = line.side === 'DEBIT' ? BigInt(1) : BigInt(-1);
          const balance = scopes.get(entry.branchId) ?? { foreign: ZERO, functional: ZERO };
          scopes.set(entry.branchId, {
            foreign: balance.foreign + sign * amountUnits(line.amount),
            functional: balance.functional + sign * amountUnits(line.functionalAmount),
          });
        }
      }
      const rate = rateFor(account.currencyCode);
      return [...scopes]
        .filter(([, balance]) => balance.foreign !== ZERO || balance.functional !== ZERO)
        .map(([branchId, balance]) => ({
          accountId: account.id,
          accountCode: account.code,
          branchId,
          currencyCode: account.currencyCode,
          ...balance,
          rate,
          target: rate === null ? null : targetOf(balance.foreign, rate),
        }));
    })
    .sort(
      (a, b) =>
        a.accountCode.localeCompare(b.accountCode) ||
        (a.branchId ?? '').localeCompare(b.branchId ?? ''),
    );
}

/** A preview's line: the code is set, the target has the minor unit's two digits, no journal. */
export function previewLineWire(line: PlanLine) {
  const adjustment = adjustmentOf(line);
  const minor = (units: bigint) => amountText(units).slice(0, -4);
  return {
    account_id: line.accountId,
    account_code: line.accountCode,
    branch_id: line.branchId,
    currency_code: line.currencyCode,
    foreign_balance: amountText(line.foreign),
    functional_balance: amountText(line.functional),
    closing_rate: line.rate,
    target_functional: line.target === null ? null : minor(line.target),
    adjustment_functional: adjustment === null ? null : amountText(adjustment),
    journal_entry_id: null,
  };
}

export const missingCurrencies = (plan: readonly PlanLine[]): string[] =>
  [...new Set(plan.filter((line) => line.rate === null).map((line) => line.currencyCode))].sort();

/** Posts the plan (every rate known): one `REVALUATION` journal per branch with an adjustment. */
export function postRevaluation(
  state: RunState,
  period: FakeFiscalPeriod,
  plan: readonly PlanLine[],
  gainLossAccountId: string | null,
  functionalCurrency: string,
  actorId: string,
  businessDateIso: string,
): FakeRevaluationRun {
  const runs = (state.revaluationRuns ??= []);
  const runId = randomUUID();
  const journalOf = new Map<string | null, string>();
  const lineOf = (
    accountId: string,
    currencyCode: string,
    adjustment: bigint,
    amount: string,
  ): FakeJournalLine => ({
    accountId,
    side: adjustment > ZERO ? 'DEBIT' : 'CREDIT',
    amount,
    currencyCode,
    functionalAmount: amountText(absolute(adjustment)),
    functionalPerUnitRate:
      currencyCode === functionalCurrency
        ? '1.0000000000'
        : (plan.find((line) => line.currencyCode === currencyCode)?.rate ?? '1.0000000000'),
    narrative: null,
    subledgerReference: null,
    sourceModule: 'accounting',
  });
  for (const branchId of new Set(plan.map((line) => line.branchId))) {
    const adjusted = plan.flatMap((line) => {
      const adjustment = adjustmentOf(line) ?? ZERO;
      return line.branchId === branchId && adjustment !== ZERO ? [{ line, adjustment }] : [];
    });
    if (adjusted.length === 0) continue;
    if (gainLossAccountId === null)
      throw new Error('checked by the run: no FX_REVALUATION account');
    const net = adjusted.reduce((total, { adjustment }) => total + adjustment, ZERO);
    const id = randomUUID();
    journalOf.set(branchId, id);
    entriesOf(state).push({
      id,
      entryNumber: nextEntryNumber(state),
      entryType: 'REVALUATION',
      branchId,
      fiscalPeriodId: period.id,
      postingDate: period.endDate,
      businessDate: businessDateIso,
      currencyCode: functionalCurrency,
      functionalCurrencyCode: functionalCurrency,
      narrative: `FX revaluation as of ${period.endDate}`,
      reversesJournalEntryId: null,
      postedAt: new Date().toISOString(),
      postedBy: actorId,
      preparedBy: null,
      lines: [
        ...adjusted.map(({ line, adjustment }) =>
          lineOf(line.accountId, line.currencyCode, adjustment, '0.000000'),
        ),
        ...(net === ZERO
          ? []
          : [lineOf(gainLossAccountId, functionalCurrency, -net, amountText(absolute(net)))]),
      ],
      request: {
        id: randomUUID(),
        sourceModule: 'accounting',
        sourceEntityType: 'FX_REVALUATION',
        sourceEntityId: runId,
        sourceReference: `fx-revaluation:${runId}:${branchId ?? 'head-office'}`,
        eventCode: 'FX_REVALUATION',
        postingRuleVersionId: null,
        correctsPostingRequestId: null,
        requestedPostingDate: null,
      },
    });
  }
  const lines = plan.map((line): FakeRevaluationLine => {
    const adjustment = adjustmentOf(line) ?? ZERO;
    return {
      accountId: line.accountId,
      branchId: line.branchId,
      currencyCode: line.currencyCode,
      foreignBalance: amountText(line.foreign),
      functionalBalance: amountText(line.functional),
      closingRate: line.rate ?? '',
      targetFunctional: amountText(line.target ?? ZERO),
      adjustmentFunctional: amountText(adjustment),
      journalEntryId: adjustment === ZERO ? null : (journalOf.get(line.branchId) ?? null),
    };
  });
  const run: FakeRevaluationRun = {
    id: runId,
    fiscalPeriodId: period.id,
    runNumber: runs.filter((earlier) => earlier.fiscalPeriodId === period.id).length + 1,
    revaluationDate: period.endDate,
    functionalCurrencyCode: functionalCurrency,
    linesAdjusted: lines.filter((line) => line.journalEntryId !== null).length,
    journalsPosted: journalOf.size,
    createdAt: new Date().toISOString(),
    createdBy: actorId,
    lines,
  };
  runs.push(run);
  return run;
}
