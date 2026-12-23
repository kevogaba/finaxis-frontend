import { problem } from './http.mts';
import type { FakeGlAccount, FakeRuleLeg } from './state.mts';

/**
 * What a version's legs would post for a set of facts: `PostingRulePolicy`, `ExchangeRulePolicy` and
 * the parts of the engine's checks the posting-rule pages meet (completion contract section 10).
 *
 * Not modelled: the reference-rate tolerance, amount and total limits, inter-branch lines, and the
 * engine's exact order among the defects of one leg.
 */

const ZERO = BigInt(0);
const TWO = BigInt(2);
const TEN = BigInt(10);
/** Every decimal is units of 10^-16: an amount (6) times a rate (10) or a percentage is exact. */
const SCALE = 16;
const ONE = TEN ** BigInt(SCALE);
const MINOR: Readonly<Record<string, number>> = { UGX: 0, RWF: 0, JPY: 0 };
const minorOf = (currency: string): number => MINOR[currency] ?? 2;

export interface Fact {
  code: string;
  amount: string;
  currencyCode: string;
  positionReference: string | null;
  rate: string | null;
  branchId: string | null;
}

export interface PostedLeg {
  account_id: string;
  side: 'DEBIT' | 'CREDIT';
  amount: string;
  currency_code: string;
  narrative: string | null;
  subledger_reference: string | null;
  functional_per_unit_rate: string | null;
  functional_amount: string | null;
  branch_id: string | null;
}

export interface Simulation {
  legs: PostedLeg[];
  problem: { code: string; detail: string } | null;
}

const refuse = (code: string, detail: string) => problem(422, `accounting.${code}`, detail);

function dec(text: string): bigint {
  const negative = text.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? text.slice(1) : text).split('.');
  const units = BigInt(`${whole}${fraction.padEnd(SCALE, '0')}`);
  return negative ? -units : units;
}

/** Rounds to the currency's minor unit, halves to even. */
function toMinor(value: bigint, currency: string): bigint {
  const step = TEN ** BigInt(SCALE - minorOf(currency));
  const magnitude = value < ZERO ? -value : value;
  let quotient = magnitude / step;
  const twice = TWO * (magnitude % step);
  if (twice > step || (twice === step && quotient % TWO !== ZERO)) quotient += BigInt(1);
  return (value < ZERO ? -quotient : quotient) * step;
}

function plain(value: bigint, currency: string): string {
  const digits = minorOf(currency);
  const units = String(value / TEN ** BigInt(SCALE - digits)).padStart(digits + 1, '0');
  return digits === 0 ? units : `${units.slice(0, -digits)}.${units.slice(-digits)}`;
}

const times = (a: bigint, b: bigint): bigint => (a * b) / ONE;
const HUNDRED = dec('100');

/** `requireWellFormed`: both sides, splits with a residual, and legs that can balance at all. */
export function requireShape(all: readonly FakeRuleLeg[]): void {
  const legs = all.filter((leg) => !leg.isRounding);
  const sides = ['DEBIT', 'CREDIT'] as const;
  if (sides.some((side) => !legs.some((leg) => leg.side === side))) {
    throw refuse('posting_rule_legs_one_sided', 'A posting rule needs a debit and a credit leg.');
  }
  const nets: bigint[] = [];
  for (const fact of new Set(legs.map((leg) => leg.amountSource))) {
    const [debit = ZERO, credit = ZERO] = sides.map((side) => {
      const own = legs.filter((leg) => leg.amountSource === fact && leg.side === side);
      const shares = own
        .filter((leg) => !leg.isResidual)
        .reduce((sum, leg) => sum + dec(leg.percentage), ZERO);
      const residual = own.some((leg) => leg.isResidual);
      if ((own.length > 1 && !residual) || shares > HUNDRED || (residual && shares >= HUNDRED)) {
        throw refuse(
          'posting_rule_split_without_residual',
          `Fact ${String(fact)} is split across legs on one side without a residual leg, or its shares leave the residual nothing to absorb.`,
        );
      }
      return residual ? HUNDRED : shares;
    });
    nets.push(debit - credit);
  }
  if (nets.some((net) => net > ZERO) !== nets.some((net) => net < ZERO)) {
    throw refuse('posting_rule_legs_never_balance', 'Debits and credits cannot be equal.');
  }
}

type AccountOf = (id: string) => FakeGlAccount | undefined;

/** `ExchangeRulePolicy`: one currency per fact, the rounding leg's account, the settling legs. */
export function requireExchangeShape(
  legs: readonly FakeRuleLeg[],
  accountOf: AccountOf,
  functional: string,
  hasRealised: boolean,
): void {
  const currencies = new Map<string, string>();
  for (const leg of legs) {
    const account = leg.accountId === null ? undefined : accountOf(leg.accountId);
    if (leg.isRounding && account?.designation !== 'FX_ROUNDING') {
      throw refuse('posting_rule_legs_invalid', 'A rounding leg names the FX-rounding account.');
    }
    if (leg.amountSource === null || account === undefined) continue;
    const seen = currencies.get(leg.amountSource) ?? account.currencyCode;
    if (seen !== account.currencyCode) {
      throw refuse(
        'posting_rule_fact_currency_conflict',
        `The legs of fact ${leg.amountSource} sit on accounts in more than one currency.`,
      );
    }
    currencies.set(leg.amountSource, seen);
  }
  const settling = legs.filter((leg) => leg.settlesAtCarrying);
  if (settling.length === 0) return;
  const places = new Set(
    settling.map((leg) => `${String(leg.accountId)} ${String(leg.amountSource)}`),
  );
  const misdirected = settling.some((leg) => {
    const account = leg.accountId === null ? undefined : accountOf(leg.accountId);
    return !account?.isMonetary || account.currencyCode === functional;
  });
  if (misdirected || places.size !== settling.length) {
    throw refuse('posting_rule_legs_invalid', 'A settlement leg names a foreign monetary account.');
  }
  if (!hasRealised) {
    throw refuse('fx_realised_account_missing', 'A settlement leg needs the FX-realised account.');
  }
}

/** The facts must be exactly those the legs draw on. */
function requireFactsFit(legs: readonly FakeRuleLeg[], facts: readonly Fact[]): void {
  const codes = facts.map((fact) => fact.code);
  if (new Set(codes).size !== codes.length) {
    throw refuse('posting_rule_fact_duplicated', 'A fact is supplied twice.');
  }
  const drawn = new Set(legs.flatMap((leg) => leg.amountSource ?? []));
  if (codes.some((code) => !drawn.has(code))) {
    throw refuse('posting_rule_fact_unused', 'The posting rule does not consume a fact.');
  }
  const missing = [...drawn].find((code) => !codes.includes(code));
  if (missing !== undefined) {
    throw refuse('posting_rule_fact_missing', `The intent supplies no amount for fact ${missing}.`);
  }
  for (const { amount, positionReference } of facts) {
    if (dec(amount) <= ZERO) throw refuse('amount_not_positive', 'An amount must be positive.');
    if (positionReference?.trim() === '') {
      throw refuse('subledger_reference_invalid', 'A sub-ledger reference is 1 to 200 characters.');
    }
  }
}

const RESTRICTED: Readonly<Record<string, string>> = {
  FX_REVALUATION: 'fx_revaluation_account_restricted',
  FX_REALISED: 'fx_realised_account_restricted',
  INTER_BRANCH: 'inter_branch_account_restricted',
};

/** The code a leg's account is refused with, or null: checked on save and again on posting. */
export function accountRefusal(account: FakeGlAccount | undefined): string | null {
  if (account?.status !== 'ACTIVE' || account.usage !== 'POSTABLE') return 'account_not_postable';
  return account.designation === null ? null : (RESTRICTED[account.designation] ?? null);
}

/**
 * Resolves the legs (their roles already replaced by accounts) and names the first defect. Shape and
 * facts are refused outright, as the platform refuses them in either mode. `arithmeticOnly` skips the
 * account checks, for a submission with role legs and no mapping set.
 */
export function simulate(
  legs: readonly FakeRuleLeg[],
  facts: readonly Fact[],
  accountOf: AccountOf,
  functional: string,
  arithmeticOnly = false,
): Simulation {
  requireShape(legs);
  requireFactsFit(legs, facts);
  const factOf = new Map(facts.map((fact) => [fact.code, fact]));
  const worth = new Map<FakeRuleLeg, { amount: bigint; functional: bigint | null }>();
  for (const [code, fact] of factOf) {
    const total = dec(fact.amount);
    const rate = fact.rate === null ? null : dec(fact.rate);
    const convert = (amount: bigint) =>
      rate === null ? null : toMinor(times(amount, rate), functional);
    for (const side of ['DEBIT', 'CREDIT']) {
      const own = legs.filter((leg) => leg.amountSource === code && leg.side === side);
      let left = total;
      let functionalLeft = convert(total);
      for (const leg of own.filter((candidate) => !candidate.isResidual)) {
        const amount = toMinor((total * dec(leg.percentage)) / HUNDRED, fact.currencyCode);
        const value = convert(amount);
        worth.set(leg, { amount, functional: value });
        left -= amount;
        functionalLeft = functionalLeft === null || value === null ? null : functionalLeft - value;
      }
      const residual = own.find((leg) => leg.isResidual);
      if (residual) worth.set(residual, { amount: left, functional: functionalLeft });
    }
  }

  let gap: bigint | null = ZERO;
  let exactGap = ZERO;
  let defect: Simulation['problem'] = null;
  const fail = (code: string, detail: string) => {
    defect ??= { code: `accounting.${code}`, detail };
  };
  const posted = new Map<FakeRuleLeg, PostedLeg>();
  for (const leg of legs) {
    const fact = leg.amountSource === null ? undefined : factOf.get(leg.amountSource);
    const value = worth.get(leg);
    if (leg.isRounding || leg.side === null || !fact || !value) continue;
    const accountId = leg.accountId ?? '';
    const account = accountOf(accountId);
    const foreign = fact.currencyCode !== functional;
    const inFunctional = value.functional ?? (foreign ? null : value.amount);
    const sign = leg.side === 'DEBIT' ? BigInt(1) : BigInt(-1);
    gap = gap === null || inFunctional === null ? null : gap + sign * inFunctional;
    exactGap += sign * (fact.rate === null ? value.amount : times(value.amount, dec(fact.rate)));
    const unusable = accountRefusal(account);
    if (arithmeticOnly) {
      if (value.amount <= ZERO) fail('amount_not_positive', 'A leg has no amount.');
    } else if (unusable !== null) fail(unusable, 'An account in the legs cannot be posted to.');
    else if (value.amount <= ZERO) fail('amount_not_positive', 'A leg has no amount.');
    else if (account?.currencyCode !== fact.currencyCode) {
      fail('leg_currency_not_account_currency', "A leg is not in its account's currency.");
    } else if (account.isControlAccount && fact.positionReference === null) {
      fail('control_account_reference_required', 'A control account needs a position reference.');
    } else if (foreign && fact.rate === null) {
      fail('exchange_rate_required', 'A foreign leg needs an exchange rate.');
    } else if (!foreign && fact.rate !== null && dec(fact.rate) !== ONE) {
      fail('exchange_rate_invalid', 'A functional leg takes no exchange rate.');
    }
    posted.set(leg, {
      account_id: accountId,
      side: leg.side,
      amount: plain(value.amount, fact.currencyCode),
      currency_code: fact.currencyCode,
      narrative: leg.narrative,
      subledger_reference: fact.positionReference,
      functional_per_unit_rate: fact.rate,
      functional_amount: value.functional === null ? null : plain(value.functional, functional),
      branch_id: fact.branchId,
    });
  }

  const rounding = legs.find((leg) => leg.isRounding);
  if (rounding && gap !== null && gap !== ZERO) {
    const magnitude = gap < ZERO ? -gap : gap;
    const halfUnit = TEN ** BigInt(SCALE - minorOf(functional)) / TWO;
    if (exactGap >= halfUnit || exactGap <= -halfUnit) {
      fail('fx_rounding_line_invalid', 'The rounding line would absorb a real difference.');
    }
    posted.set(rounding, {
      account_id: rounding.accountId ?? '',
      side: gap > ZERO ? 'CREDIT' : 'DEBIT',
      amount: plain(magnitude, functional),
      currency_code: functional,
      narrative: rounding.narrative,
      subledger_reference: null,
      functional_per_unit_rate: null,
      functional_amount: null,
      branch_id: null,
    });
    gap = ZERO;
  }
  if (gap !== null && gap !== ZERO) fail('unbalanced_posting', 'Debits and credits differ.');
  return { legs: legs.flatMap((leg) => posted.get(leg) ?? []), problem: defect };
}
