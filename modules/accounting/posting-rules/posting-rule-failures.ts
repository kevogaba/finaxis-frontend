import type { ActionResult } from '@/lib/api/action-result';

export interface Named {
  formError: string;
  fieldErrors?: Partial<Record<string, string>>;
}
/** Keyed by the problem code without its `accounting.` prefix. */
export type Failures = Partial<Record<string, Named>>;

const PREFIX = 'accounting.';
const CHECK_FIELDS = 'Check the highlighted fields and try again.';
export const REASON_REQUIRED = 'Give a reason of at least 3 characters.';
export const REASON_TOO_LONG = 'Keep the reason under 500 characters.';

export const say = (formError: string): Named => ({ formError });
export const onField = (field: string, message: string): Named => ({
  formError: CHECK_FIELDS,
  fieldErrors: { [field]: message },
});

export const COMMON: Failures = {
  forbidden: say("You don't have permission to do this."),
  posting_rule_not_found: say('This rule no longer exists. Go back to the list.'),
  posting_rule_version_not_found: say('This version no longer exists. Go back to the rule.'),
  posting_rule_transition_not_allowed: say(
    "This version's status has changed, so this can't be done now. Refresh the page.",
  ),
  posting_rule_version_stale: say(
    'This version changed since you opened it. Refresh the page and check it again.',
  ),
  posting_retries_exhausted: say(
    'Someone else was changing the same records. Try again in a moment.',
  ),
  business_date_unavailable: say(
    'The organisation has no business date yet. Set it, then try again.',
  ),
  functional_currency_unavailable: say(
    'The organisation has no functional currency yet. Set it, then try again.',
  ),
};

/** The accounts a leg may name: checked when a version is saved, submitted and approved. */
export const ACCOUNTS: Failures = {
  account_not_postable: say(
    "An account in the legs can't be posted to any more. It must be active and postable. Edit the version and choose another.",
  ),
  fx_revaluation_account_restricted: say(
    'Only the period-end revaluation posts to the FX revaluation account. Choose another account.',
  ),
  fx_realised_account_restricted: say(
    'The realised gain or loss is posted for you. Choose another account.',
  ),
  retained_earnings_account_restricted: say(
    'Only the year-end close and a surplus appropriation post to the retained earnings account. Choose another account.',
  ),
  statutory_reserve_account_restricted: say(
    'Only a surplus appropriation posts to the statutory reserve account. Choose another account.',
  ),
  inter_branch_account_restricted: say(
    'Inter-branch lines are posted for you. Choose another account.',
  ),
};

/** The rules a whole set of legs must meet: a preview, a submission and an approval check them. */
export const SHAPE: Failures = {
  posting_rule_legs_invalid: say(
    'The legs break a rule about special legs. A rounding leg needs the FX rounding account. A leg that settles a foreign balance needs a foreign-currency monetary account, and must be the only leg of its amount on that account.',
  ),
  posting_rule_legs_one_sided: say('A version needs at least one debit leg and one credit leg.'),
  posting_rule_split_without_residual: say(
    'An amount is split over several legs on one side. One of them must take what is left, and the others must leave something for it.',
  ),
  posting_rule_legs_never_balance: say(
    'The legs take more on one side than on the other, so debits and credits can never be equal.',
  ),
  posting_rule_fact_currency_conflict: say(
    'The legs of one amount post to accounts in different currencies. Use accounts in one currency for each amount.',
  ),
  fx_realised_account_missing: say(
    'A leg that settles a foreign balance needs a realised FX gain or loss account. Set one up in the chart of accounts first.',
  ),
};

/** What is wrong with the sample amounts, or with what they would post. */
export const SAMPLE: Failures = {
  posting_rule_preview_required: say('Enter a sample amount for each amount the legs use.'),
  posting_rule_fact_missing: say(
    'An amount the legs use has no sample. The version may have changed: reload the page.',
  ),
  posting_rule_fact_unused: say(
    'There is a sample for an amount no leg uses. The version may have changed: reload the page.',
  ),
  posting_rule_fact_duplicated: say('An amount has two samples. Give one for each.'),
  amount_not_positive: say(
    'A leg comes to zero with these amounts. Try a larger amount, or change the shares.',
  ),
  amount_precision_exceeded: say('An amount has more decimals than its currency uses.'),
  amount_too_large: say('An amount is too large. Try a smaller one.'),
  journal_total_too_large: say('The journal total is too large. Try smaller amounts.'),
  currency_invalid: say("One of the currency codes isn't a currency."),
  leg_currency_not_account_currency: say(
    "An amount's currency is not the currency of the account it posts to. Change the sample's currency, or the account.",
  ),
  subledger_reference_invalid: say('A position reference must be 1 to 200 characters.'),
  control_account_reference_required: say(
    'A leg posts to a control account, so its amount needs a position reference, such as a loan or deposit account number.',
  ),
  exchange_rate_required: say('An amount in a foreign currency needs an exchange rate.'),
  exchange_rate_invalid: say(
    "An exchange rate can't be used. Give a rate above zero for a foreign currency, and none for your own.",
  ),
  exchange_rate_outside_tolerance: say(
    'An exchange rate is too far from the approved reference rate. Check the rate, or have a new reference rate approved.',
  ),
  exchange_rate_reference_missing: say(
    'There is no recent approved reference rate for one of the currencies. Have one approved first.',
  ),
  functional_amount_mismatch: say(
    "An amount and its exchange rate don't give the value in your own currency. Check them.",
  ),
  functional_amount_rounds_to_zero: say(
    'An amount is worth less than one cent in your own currency. Try a larger amount.',
  ),
  fx_rounding_line_invalid: say(
    "The difference between debits and credits is more than currency rounding, so the rounding leg can't take it. Check the amounts and rates.",
  ),
  unbalanced_posting: say(
    "Debits and credits aren't equal with these amounts. Check the sample amounts, then the legs.",
  ),
  inter_branch_account_missing: say(
    'The amounts belong to more than one branch, and there is no inter-branch account. Set one up in the chart of accounts first.',
  ),
  inter_branch_origin_required: say(
    'Select a branch at the top of the page first: these amounts belong to more than one branch.',
  ),
  branch_not_in_organisation: say("A branch isn't one of your organisation's."),
  mapping_set_required: say(
    'The legs use account roles, so choose a mapping set to try them with.',
  ),
  mapping_set_not_found: say('That mapping set no longer exists. Choose another.'),
  mapping_set_not_approved: say('That mapping set is no longer approved. Choose another.'),
  mapping_role_missing: say(
    'That mapping set has no account for one of the roles these legs use. Choose another set.',
  ),
};

export const REASON: Failures = {
  posting_rule_reason_required: onField('reason', REASON_REQUIRED),
  reason_too_long: onField('reason', REASON_TOO_LONG),
};

export const bareCode = (code: string): string =>
  code.startsWith(PREFIX) ? code.slice(PREFIX.length) : code;

/** The named message for a problem code, or `null` when these failures don't name it. */
export function namedMessage(code: string, failures: Failures): string | null {
  const bare = bareCode(code);
  return Object.hasOwn(failures, bare) ? (failures[bare]?.formError ?? null) : null;
}

/** Replaces the generic message with the named one, and marks the field it is about. */
export function namedFailure(result: ActionResult, failures: Failures): ActionResult {
  if (result.ok || result.code === null) return result;
  const bare = bareCode(result.code);
  const named = Object.hasOwn(failures, bare) ? failures[bare] : undefined;
  if (named === undefined) return result;
  return {
    ...result,
    formError: named.formError,
    fieldErrors: { ...result.fieldErrors, ...named.fieldErrors },
  };
}
