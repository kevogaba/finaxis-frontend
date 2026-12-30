import { compareAmounts } from '@/lib/accounting/money';
import { formatCash } from '@/modules/payments/tills/till-rules';
import type { WithdrawalOutlook } from './withdrawal-contract';
import { needsNotice, withdrawalProblem, withdrawalRefusals } from './withdrawal-rules';

/** An account a teller can pay from, with what a withdrawal of it would meet now. */
export interface TillAccount {
  id: string;
  label: string;
  outlook: WithdrawalOutlook;
}

/** The first thing wrong with savings to pay in cash from a till, or `null`. A notice is given on the
 * account's own page: no cash changes hands for it. */
export function tillSavingsProblem(
  amount: string,
  outlook: WithdrawalOutlook,
  cashInTill: string,
): string | null {
  const [refusal] = withdrawalRefusals(outlook.refusals);
  if (refusal) return refusal;
  const problem = withdrawalProblem(amount, outlook);
  if (problem) return problem;
  if (needsNotice(outlook, amount)) {
    return 'The by-laws ask for notice of an amount this large. Give it on the account’s own page.';
  }
  return compareAmounts(amount, cashInTill) > 0
    ? `Your till holds ${formatCash(cashInTill, outlook.currencyCode)}. Get cash from the vault first.`
    : null;
}
