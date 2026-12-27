const PREFIX = 'accounting.';
const CHECK_FIELDS = 'Check the highlighted fields and try again.';

/** A named failure: a sentence for the form, and the field a cause belongs to, when there is one. */
export interface Named {
  formError: string;
  fieldErrors?: Partial<Record<string, string>>;
}
/** Keyed by the problem code without its `accounting.` prefix. */
export type Failures = Partial<Record<string, Named>>;

export const onField = (field: string, message: string): Named => ({
  formError: CHECK_FIELDS,
  fieldErrors: { [field]: message },
});

/** The causes a create, an amend, a submit and an approve share (D.6, E.4), on the lines. */
export const LINE_CAUSES: Failures = {
  manual_journal_lines_invalid: onField(
    'lines',
    'A journal needs 2 to 200 lines, each with an amount above zero.',
  ),
  unbalanced_posting: onField('lines', 'Debits and credits must be equal.'),
  account_not_postable: onField(
    'lines',
    "A line's account can't take manual entries (a header, inactive or control account, or one closed to manual posting). Choose another account.",
  ),
  leg_currency_not_account_currency: onField(
    'lines',
    "A line's currency must be its account's currency.",
  ),
  exchange_rate_invalid: onField(
    'lines',
    'A rate must be positive, and exactly 1 for a line in the functional currency.',
  ),
  functional_amount_mismatch: onField(
    'lines',
    "A line's functional amount doesn't match its amount times its rate. Check the rate.",
  ),
  functional_amount_rounds_to_zero: onField(
    'lines',
    "A line's amount converts to less than the smallest unit of the functional currency.",
  ),
  amount_not_positive: onField('lines', 'Every amount must be above zero.'),
  amount_precision_exceeded: onField(
    'lines',
    'An amount has more decimal places than its currency allows.',
  ),
  amount_too_large: onField('lines', 'An amount is too large: at most 17 digits before the point.'),
  currency_invalid: onField('lines', "A line's currency isn't supported."),
  settlement_not_reducing: onField(
    'lines',
    'A line that settles at the carrying value must be on a foreign-currency monetary account, and reduce its balance by no more than what is there.',
  ),
  settlement_lines_not_combined: onField(
    'lines',
    'Only one line per account can settle at the carrying value. Combine them into one.',
  ),
  fx_realised_account_missing: onField(
    'lines',
    'Settling at the carrying value needs an account with the Realised FX gain or loss designation. Set one up in the chart of accounts first.',
  ),
  retained_earnings_account_restricted: onField(
    'lines',
    'A line is on the retained earnings account, which only the year-end close and a surplus appropriation post to. Choose another account.',
  ),
  statutory_reserve_account_restricted: onField(
    'lines',
    'A line is on the statutory reserve account, which only a surplus appropriation posts to. Choose another account.',
  ),
};

export const APPROVE_LINE_CAUSES: Failures = {
  ...LINE_CAUSES,
  // Posting a settlement also needs the realised account, which no line names.
  account_not_postable: onField(
    'lines',
    "A line's account can't take manual entries: choose another account. If a line settles at the carrying value, the Realised FX gain or loss account must be active too.",
  ),
  exchange_rate_required: onField(
    'lines',
    'Every foreign-currency line needs its exchange rate before the journal can be submitted. Edit the draft to add them.',
  ),
  settlement_carrying_value_zero: onField(
    'lines',
    "A line can't settle at the carrying value, because the balance it settles is carried at zero. Clear that option on the line.",
  ),
};

/** What stands in a journal's way, where no form field takes the message. */
const JOURNAL_PROBLEMS: Partial<Record<string, string>> = {
  posting_date_in_future: "The posting date is after today's business date.",
  transaction_date_in_future: 'The transaction date is in the future.',
  business_date_not_open: "Today's business date isn't open for posting yet.",
  business_date_unavailable: "The organisation's business date can't be read right now.",
  fiscal_period_not_found:
    'No fiscal period covers the posting date. Add the period in the fiscal calendar first.',
  fiscal_period_not_yet_open: "The posting date's fiscal period hasn't been opened yet.",
  fiscal_period_closed: "The posting date's fiscal period is closed.",
  fiscal_period_locked: "The posting date's fiscal period is locked.",
  organisation_not_postable: "Your organisation can't take postings right now.",
  branch_not_postable: "The journal's branch can't take postings right now.",
  fx_rounding_line_invalid: 'The FX rounding line carries more than rounding.',
  exchange_rate_outside_tolerance:
    "A line's exchange rate is too far from the approved daily rate. Correct the rate, or have a new daily rate approved.",
  exchange_rate_reference_missing:
    "There is no approved daily rate recent enough to check a line's exchange rate against.",
  journal_total_too_large: "This journal's total is too large to post.",
};

/** A sentence for a refusal the preview expects. The platform's own words are never shown. */
export function journalProblemMessage(code: string): string {
  const bare = code.startsWith(PREFIX) ? code.slice(PREFIX.length) : code;
  const known = Object.hasOwn(JOURNAL_PROBLEMS, bare) ? JOURNAL_PROBLEMS[bare] : undefined;
  const ofLines = Object.hasOwn(APPROVE_LINE_CAUSES, bare)
    ? APPROVE_LINE_CAUSES[bare]?.fieldErrors?.lines
    : undefined;
  return known ?? ofLines ?? 'Another check fails. Ask an administrator to look at the journal.';
}
