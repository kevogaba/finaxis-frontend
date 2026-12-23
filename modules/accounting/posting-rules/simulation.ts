import { sumAmounts } from '@/lib/accounting/money';
import type { ActionResult } from '@/lib/api/action-result';
import type { SimulatedLeg } from './posting-rule-contract';
import { ACCOUNTS, COMMON, namedMessage, SAMPLE, SHAPE } from './posting-rule-failures';

const UNNAMED =
  'These amounts would be refused, for a reason this page has no words for. Check the amounts, the rates and the legs.';

export interface ResultLeg extends SimulatedLeg {
  /** `1000 · Cash`, or `null` when this person can't read the chart. */
  accountLabel: string | null;
}

/** What a preview or a dry run found, ready to show. */
export interface Simulation {
  legs: ResultLeg[];
  /** The first thing a posting would be refused for, in words. */
  problem: string | null;
  functionalCurrency: string | null;
  /** The rule names a currency these amounts are not in, so it would not answer this event. */
  otherCurrency: boolean;
  /** A leg settles a foreign balance, which posts at the value in the books. */
  settles: boolean;
  /** The version a dry run chose; `null` on a preview, or when it could not be read. */
  version: { href: string; label: string } | null;
}

export type SimulationState =
  { ok: true; simulation: Simulation } | Extract<ActionResult, { ok: false }>;

/** The platform's problem code in words: never its own text, which can name codes and ids. */
export const problemText = (code: string | null): string | null =>
  code === null
    ? null
    : (namedMessage(code, { ...COMMON, ...ACCOUNTS, ...SHAPE, ...SAMPLE }) ?? UNNAMED);

/** A leg's value in the organisation's own currency; `null` when no rate was given for it. */
export function functionalValue(
  leg: SimulatedLeg,
  functionalCurrency: string | null,
): string | null {
  return leg.functionalAmount ?? (leg.currencyCode === functionalCurrency ? leg.amount : null);
}

/** Both sides in the organisation's own currency; `null` while a leg's value there is unknown. */
export function totalsOf(
  legs: readonly SimulatedLeg[],
  functionalCurrency: string | null,
): { debits: string; credits: string } | null {
  const total = (side: string) => {
    const values = legs
      .filter((leg) => leg.side === side)
      .map((leg) => functionalValue(leg, functionalCurrency));
    return values.includes(null) ? null : sumAmounts(values.flatMap((value) => value ?? []));
  };
  const debits = total('DEBIT');
  const credits = total('CREDIT');
  return legs.length === 0 || debits === null || credits === null ? null : { debits, credits };
}
