import { AUTHORITY_LIMIT_EXCEEDED_MESSAGE } from '@/lib/api/problem';
import type { Failures } from '../opening-balances/opening-failures';
import type { AppropriationTransition } from './appropriation-rules';

const say = (formError: string) => ({ formError });
const onField = (field: string, message: string) => ({
  formError: 'Check the highlighted fields and try again.',
  fieldErrors: { [field]: message },
});

export const REASON_MIN = 'Give a reason of at least 3 characters.';
export const REASON_TOO_LONG = 'Keep the reason under 500 characters.';

const CURRENCY_BUSY =
  "The functional currency was being changed. Try again in a moment; it's safe to retry.";
const NOT_IN_STATE = 'This appropriation has moved on since you opened it. Refresh to see it.';

/** What any act can meet. */
export const COMMON: Failures = {
  appropriation_not_found: say('This appropriation no longer exists. Go back to the list.'),
  appropriation_transition_not_allowed: say(NOT_IN_STATE),
  appropriation_stale: say(
    'This appropriation changed after you opened it. Refresh and check it, then try again.',
  ),
  posting_retries_exhausted: say("The ledger was busy. Try again; it's safe to retry."),
  context_mismatch: say('Your session changed while you were working. Refresh and try again.'),
  no_active_context: say('Your session changed while you were working. Refresh and try again.'),
  system_actor_refused: say("A system account can't make this change."),
  reason_too_long: onField('reason', REASON_TOO_LONG),
};

/** What the platform judges at every write: the year, its surplus and the accounts. */
export const JUDGED: Failures = {
  appropriation_year_not_closed: say(
    'No closed fiscal year ends on this date. Close the year first, or correct the year end.',
  ),
  appropriation_surplus_not_in_ledger: say(
    "This year ended before your opening balances and the ledger has no close for it. Declare the year's surplus instead.",
  ),
  appropriation_declared_surplus_not_allowed: say(
    'A surplus can be declared only for a year that ended on or before the date of your opening balances, and that the ledger has no close for. Take it from the ledger instead.',
  ),
  appropriation_declared_year_overlaps: say(
    'Another posted appropriation has a year end less than twelve months from this one.',
  ),
  appropriation_dates_invalid: say(
    'The AGM must be after the year end, and the posting date on or after the AGM.',
  ),
  appropriation_lines_invalid: say(
    "Every amount must be above zero, and every account an active equity account in the organisation's currency that isn't a control, retained earnings or statutory reserve account.",
  ),
  gl_account_not_found: say('An account no longer exists. Choose another one.'),
  statutory_reserve_account_missing: say(
    'No account is designated as the statutory reserve. Set one up in the chart of accounts first.',
  ),
  functional_currency_unavailable: say(
    'Your organisation has no functional currency. Ask an administrator to set the base currency.',
  ),
};

/** What submitting and approving check as well. */
const RULES: Failures = {
  ...JUDGED,
  appropriation_exists: say("This year's surplus has already been appropriated."),
  reserve_transfer_below_minimum: say(
    'The transfer to the statutory reserve is below the minimum your regulator sets.',
  ),
  appropriation_exceeds_retained_earnings: say('The lines take more than retained earnings holds.'),
  retained_earnings_account_missing: say(
    'No account is designated as retained earnings. Set one up in the chart of accounts first.',
  ),
  business_date_unavailable: say(
    "The organisation's business date can't be read right now. Try again in a moment.",
  ),
  'regulatory.binding_missing': say(
    'Your organisation has no regulatory pack in force on the posting date, so the minimum reserve transfer is unknown.',
  ),
  'regulatory.pack_version_missing': say(
    'No version of your regulatory pack is in force on the posting date, so the minimum reserve transfer is unknown.',
  ),
  'regulatory.parameter_missing': say(
    "Your regulatory pack doesn't hold the minimum reserve transfer yet, so a surplus can't be appropriated. The platform team has to publish it.",
  ),
  'regulatory.pack_version_content_mismatch': say(
    "Your regulatory pack didn't pass its check, so nothing was changed. Contact support.",
  ),
};

/** The ledger's own refusals of a posting. */
const ENGINE: Failures = {
  authority_limit_exceeded: say(AUTHORITY_LIMIT_EXCEEDED_MESSAGE),
  business_date_not_open: say(
    "Today's business date isn't open for posting yet. Try again once the day is open.",
  ),
  business_date_unavailable: say(
    "The organisation's business date can't be read right now. Try again in a moment.",
  ),
  organisation_not_postable: say("Your organisation can't take postings right now."),
  account_not_postable: say(
    "An account can't take postings now. Activate it in the chart of accounts first.",
  ),
  journal_total_too_large: say("The journal's total is too large to post."),
  functional_currency_changed: say(CURRENCY_BUSY),
  functional_currency_lock_timeout: say(CURRENCY_BUSY),
  journal_sequence_missing: say(
    "Journal numbering isn't set up for your organisation. Contact support.",
  ),
  posting_request_conflict: say('This was already posted. Refresh to see it.'),
};

/** Creating or changing a draft: a refusal about one field is said on it. */
export const SAVE_FAILURES: Failures = {
  ...COMMON,
  ...JUDGED,
  appropriation_not_the_maker: say('Only the person who created this draft can change it.'),
  appropriation_year_not_closed: onField(
    'yearEndDate',
    'No closed fiscal year ends on this date. Close the year first, or correct the date.',
  ),
  appropriation_declared_year_overlaps: onField(
    'yearEndDate',
    'Another posted appropriation has a year end less than twelve months from this one.',
  ),
  appropriation_dates_invalid: onField(
    'agmDate',
    'The AGM must be after the year end, and the posting date on or after the AGM.',
  ),
  appropriation_surplus_not_in_ledger: onField(
    'surplusSource',
    "This year ended before your opening balances and the ledger has no close for it. Declare the year's surplus instead.",
  ),
  appropriation_declared_surplus_not_allowed: onField(
    'surplusSource',
    'A surplus can be declared only for a year that ended on or before the date of your opening balances, and that the ledger has no close for. Take it from the ledger instead.',
  ),
  appropriation_surplus_source_invalid: onField(
    'surplusSource',
    'Declare a surplus only when it is not taken from the ledger.',
  ),
  statutory_reserve_account_missing: onField(
    'statutoryReserveAmount',
    'No account is designated as the statutory reserve. Set one up in the chart of accounts first.',
  ),
  appropriation_narrative_too_long: onField('narrative', 'Keep the narrative to 500 characters.'),
};

const SELF_APPROVAL = say('You prepared this appropriation, so someone else must decide.');
const NOT_THE_MAKER = say('Only the person who created this draft can do this.');

export const TRANSITION_FAILURES: Readonly<Record<AppropriationTransition, Failures>> = {
  submit: { ...COMMON, ...RULES, appropriation_not_the_maker: NOT_THE_MAKER },
  cancel: { ...COMMON, appropriation_not_the_maker: NOT_THE_MAKER },
  cancelStranded: {
    ...COMMON,
    draft_cancel_reason_required: onField('reason', REASON_MIN),
    draft_cancel_reason_too_long: onField('reason', REASON_TOO_LONG),
  },
  approve: {
    ...COMMON,
    ...RULES,
    ...ENGINE,
    appropriation_self_approval: SELF_APPROVAL,
    appropriation_surplus_changed: say(
      "The year's surplus changed after this was submitted. Reject it so its maker can submit it again.",
    ),
    // The route's gate and the ledger's prior-period rule both answer with this code.
    forbidden: say(
      "You don't have permission to approve this. Posting to an earlier fiscal period also needs the prior-period permission.",
    ),
    posting_date_in_future: say(
      "The posting date is after today's business date. Approve it once that day is reached, or reject it so its maker can change the date.",
    ),
    fiscal_period_not_found: say(
      'No fiscal period covers the posting date. Add it in the fiscal calendar first.',
    ),
    fiscal_period_not_yet_open: say("The posting date's fiscal period hasn't been opened yet."),
    fiscal_period_closed: say(
      "The posting date's fiscal period is closed. Reject this so its maker can change the date.",
    ),
    fiscal_period_locked: say(
      "The posting date's fiscal period is locked. Reject this so its maker can change the date.",
    ),
  },
  reject: {
    ...COMMON,
    appropriation_self_approval: SELF_APPROVAL,
    appropriation_reject_reason_required: onField('reason', REASON_MIN),
  },
  reverse: {
    ...COMMON,
    ...ENGINE,
    appropriation_self_reversal: say(
      'You prepared or approved this appropriation, so someone else must reverse it.',
    ),
    appropriation_has_dividend: say(
      'A dividend or yearly interest rests on this appropriation. Cancel or reverse the dividend first, or undo the interest.',
    ),
    appropriation_reversal_reason_required: onField('reason', REASON_MIN),
    reversal_date_before_original: onField(
      'postingDate',
      "A reversal can't be dated before the journal it reverses.",
    ),
    posting_date_in_future: onField(
      'postingDate',
      "The reversal date is after today's business date.",
    ),
    fiscal_period_not_found: onField('postingDate', 'No fiscal period covers this date.'),
    fiscal_period_not_yet_open: onField(
      'postingDate',
      "This date's fiscal period hasn't been opened yet.",
    ),
    fiscal_period_closed: onField('postingDate', "This date's fiscal period is closed."),
    fiscal_period_locked: onField('postingDate', "This date's fiscal period is locked."),
    forbidden: say(
      "You don't have permission to reverse this. A date in an earlier fiscal period also needs the prior-period permission.",
    ),
  },
};
