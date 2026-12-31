import type { ActionResult } from '@/lib/api/action-result';
import { explainAll } from '@/modules/members/applications/draft-input';

/** Why money that payments moves could not be booked, the same wherever it is booked from. `what` is
 * what was not booked, as in "the difference", and `rules` whose posting rules decide it. */
export function explainPosting(
  result: ActionResult,
  what: string,
  rules = 'the payments posting rules',
): ActionResult {
  const known = explainAll(result, [
    [
      'accounting.context_mismatch',
      'This belongs to another branch than the one you have selected. Select its branch and try again.',
    ],
    ['accounting.posting_retries_exhausted', "The ledger was busy. Try again; it's safe to retry."],
    [
      'payments.mapping_set_missing',
      `Nothing was booked: the institution hasn't chosen the account mapping set for payments. Ask an administrator to set it under Settings.`,
    ],
    [
      'payments.business_day_not_open',
      'The business day is not open. Try again once the next day opens.',
    ],
  ]);
  if (known !== result || known.ok || !known.code?.startsWith('accounting.')) return known;
  return {
    ...known,
    formError: `The accounts didn't take ${what}, so nothing was booked. Ask whoever keeps the accounts to check ${rules} and the open period, then try again.`,
  };
}
