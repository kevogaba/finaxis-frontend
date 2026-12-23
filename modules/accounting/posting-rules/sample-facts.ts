import { amountSourcesOf } from './leg-shape';
import type { FactFormValues } from './facts-schema';
import type { RuleLeg } from './posting-rule-contract';

interface KnownAccount {
  currencyCode: string;
  isControlAccount: boolean;
}

/** One amount to sample, and what the legs say about it. */
export interface FactPrompt {
  code: string;
  currencyCode: string;
  /** A leg posts it to a control account, so it needs a position reference. */
  needsReference: boolean;
}

/**
 * The amounts a version needs, in leg order. An amount starts in the currency of the account it
 * posts to; where a role hides the account, in the rule's currency or the organisation's own.
 */
export function factPrompts(
  legs: readonly RuleLeg[],
  accounts: ReadonlyMap<string, KnownAccount>,
  fallbackCurrency: string | null,
): FactPrompt[] {
  return amountSourcesOf(legs).map((code) => {
    const known = legs.flatMap((leg) => {
      const account = leg.accountId === null ? undefined : accounts.get(leg.accountId);
      return leg.amountSource === code && account !== undefined ? [account] : [];
    });
    return {
      code,
      currencyCode: known[0]?.currencyCode ?? fallbackCurrency ?? '',
      needsReference: known.some((account) => account.isControlAccount),
    };
  });
}

export const blankFact = (prompt: Pick<FactPrompt, 'code' | 'currencyCode'>): FactFormValues => ({
  code: prompt.code,
  amount: '',
  currencyCode: prompt.currencyCode,
  rate: '',
  positionReference: '',
});
