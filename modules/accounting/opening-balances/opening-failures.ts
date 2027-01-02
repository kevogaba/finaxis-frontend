import type { ActionResult } from '@/lib/api/action-result';
import type { RowProblems } from '@/lib/accounting/row-problems';

/** A named failure: a sentence for the form, and the field a cause belongs to, when there is one. */
interface Named {
  formError: string;
  fieldErrors?: Partial<Record<string, string>>;
}
/** Keyed by the problem code without its `accounting.` prefix. */
export type Failures = Partial<Record<string, Named>>;

/** An action's result, with the rows the platform refused when it named any. */
export type OpeningActionResult = ActionResult & { rowProblems?: RowProblems };

const PREFIX = 'accounting.';
const CHECK_FIELDS = 'Check the highlighted fields and try again.';

const say = (formError: string): Named => ({ formError });
const onField = (field: string, message: string): Named => ({
  formError: CHECK_FIELDS,
  fieldErrors: { [field]: message },
});

export const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
export const DESCRIPTION_TOO_LONG = 'Keep the description under 500 characters.';
export const REASON_MIN = 'Give a reason of at least 3 characters.';

/** Replaces the generic status message with the named one for a known problem code. */
export function namedFailure(result: ActionResult, failures: Failures): ActionResult {
  if (result.ok || result.code === null) return result;
  const bare = result.code.startsWith(PREFIX) ? result.code.slice(PREFIX.length) : result.code;
  const named = Object.hasOwn(failures, bare) ? failures[bare] : undefined;
  if (named === undefined) return result;
  return {
    ...result,
    formError: named.formError,
    fieldErrors: { ...result.fieldErrors, ...named.fieldErrors },
  };
}

const BUSY = "The ledger was busy. Try again; it's safe to retry.";
const NO_BUSINESS_DATE =
  "The organisation's business date can't be read right now. Try again in a moment.";
const TRADING_STARTED =
  'Other journals have already been posted, and opening balances must come before any of them.';

const COMMON: Failures = {
  opening_batch_not_found: say(
    'These opening balances no longer exist. Go back to the opening balances list.',
  ),
  posting_retries_exhausted: say(BUSY),
  context_mismatch: say('Your session changed while you were working. Refresh and try again.'),
  no_active_context: say('Your session changed while you were working. Refresh and try again.'),
  system_actor_refused: say("A system account can't make this change."),
};

const DETAILS: Failures = {
  opening_description_too_long: onField('description', DESCRIPTION_TOO_LONG),
  opening_date_not_before_business_date: onField(
    'openingDate',
    "Choose a date before the organisation's business date.",
  ),
  business_date_unavailable: say(NO_BUSINESS_DATE),
};

export const CREATE_FAILURES: Failures = {
  ...COMMON,
  ...DETAILS,
  functional_currency_unavailable: say(
    'Your organisation has no functional currency yet. Ask an administrator to set the base currency first.',
  ),
  opening_after_first_journal: say(
    `${TRADING_STARTED} You can't add opening balances now. Record a manual journal instead.`,
  ),
  opening_batch_exists: say(
    'Your organisation already has opening balances that are a draft, waiting for approval or posted. Open those from the list. New ones can start only after they are cancelled or reversed.',
  ),
};

const DRAFT: Failures = {
  opening_batch_not_the_maker: say('Only the person who created this draft can change it.'),
  opening_batch_not_editable: say(
    "These opening balances are no longer a draft, so they can't be changed. Refresh to see their status.",
  ),
  opening_batch_stale: say(
    'These opening balances changed after you opened this page. Reload it to see the latest, then make your changes again.',
  ),
};

export const AMEND_FAILURES: Failures = { ...COMMON, ...DETAILS, ...DRAFT };

export const LINES_FAILURES: Failures = {
  ...COMMON,
  ...DRAFT,
  opening_lines_invalid: say(
    'Some lines were not accepted, so nothing was saved. Correct them and save again.',
  ),
  request_body_too_large: say('There is too much to save at once. Use fewer or shorter lines.'),
};

const IMPORT_TOO_LARGE = say(
  'This file is too large. It can hold up to 524,288 characters and 2,000 lines.',
);

export const IMPORT_FAILURES: Failures = {
  ...COMMON,
  ...DRAFT,
  opening_import_invalid: say(
    "Some rows were not accepted, so nothing was imported. Correct the file and choose it again. It's checked again from the start, so other problems can still show.",
  ),
  opening_batch_empty: say('This file has a header but no lines, so nothing was imported.'),
  opening_batch_too_large: IMPORT_TOO_LARGE,
  request_body_too_large: IMPORT_TOO_LARGE,
};

/** What submit and approve both check (contract section 4). The remedy differs, so approve adds one. */
const CONTENT: Readonly<Record<string, string>> = {
  opening_currency_changed:
    "The organisation's functional currency changed after this batch was created. Cancel it and start again.",
  business_date_unavailable: NO_BUSINESS_DATE,
  opening_date_not_before_business_date:
    "The opening date must be before the organisation's business date. Change the date.",
  fiscal_period_not_found:
    'No fiscal period covers the opening date. Add one in the fiscal calendar, or change the date.',
  fiscal_period_not_yet_open:
    "The opening date's fiscal period isn't open yet. Open it in the fiscal calendar first.",
  fiscal_period_closed:
    "The opening date's fiscal period is closed. Change the date to one in an open period.",
  fiscal_period_locked:
    "The opening date's fiscal period is locked. Change the date to one in an open period.",
  opening_after_first_journal: `${TRADING_STARTED} These can't be posted.`,
  opening_batch_empty: 'Add at least two lines first.',
  opening_lines_invalid:
    'Some lines are no longer valid, because an account or branch changed. Correct them and try again.',
  branch_not_postable: "A line's branch isn't active. Activate the branch or change the line.",
  fx_rounding_line_invalid:
    'The FX rounding line carries more than rounding, or there is more than one. Correct the lines so the rest balance.',
  opening_batch_unbalanced:
    'Debits and credits must be equal in the functional currency. Correct the lines first.',
  journal_total_too_large: "One branch's total is too large to post. Check the amounts.",
  inter_branch_account_missing:
    'The lines cover more than one branch, which needs an active account with the inter-branch designation. Set one up in the chart of accounts first.',
  opening_subledger_detail_unavailable:
    "A line is on a control account that can't be opened yet, because nothing gives its detail. Only share capital, member deposits, savings, interest owed on savings, loans, interest owed on loans and teller cash can. Remove the other lines.",
  opening_subledger_detail_mismatch:
    "A branch's line on a control account doesn't equal its detail. Compare them on the Members' shares, Member deposits, Savings and Loans tabs, and teller cash with the first count of the tills. Then correct one of them.",
  // Codes of another module keep their prefix.
  'shares.opening_first_payment_invalid':
    "A member's first payment is after the opening date. Correct it on the Members' shares tab.",
  'deposits.opening_last_use_invalid':
    "An account was last used after the opening date, or its fixed or call period doesn't run on it. Correct it on the Savings tab.",
  'deposits.member_not_eligible':
    'A member whose deposits or savings are listed is leaving or has left. Remove their accounts first.',
  'deposits.opening_line_stale':
    "A member's account was opened or closed elsewhere after it was listed. Reject the batch, so its maker can list it again.",
  'lending.opening_line_stale':
    "A loan no longer fits: its product's rules changed, or its number was given to another loan. Reject the batch, so its maker can list it again.",
  'lending.opening_member_not_eligible':
    'A member whose loan is listed is leaving or has left. Remove the loan first.',
  'lending.opening_fees_differ':
    "The charges and penalties on the Loans tab don't equal the batch's lines on the accounts for them, in each branch. Correct one of them.",
  'lending.opening_pledge_too_high':
    "More is kept back for a loan than the member's own deposits hold. Correct it on the Loans tab, or the deposits on theirs.",
  account_not_postable: "A line's account can't take postings any more. Choose another account.",
  organisation_not_postable: "Your organisation can't take postings right now.",
};

/** What a check found, in our words; a check this page doesn't know yet is still told. */
export function openingProblemMessage(code: string): string {
  const bare = code.startsWith(PREFIX) ? code.slice(PREFIX.length) : code;
  return (
    (Object.hasOwn(CONTENT, bare) ? CONTENT[bare] : undefined) ??
    'Another check fails. Ask an administrator to look at the batch.'
  );
}

/** Faults of the ledger itself; nobody fixes the batch for them. */
const ENGINE: Failures = {
  journal_sequence_missing: say(
    "Journal numbering isn't set up for your organisation. Contact support.",
  ),
  functional_currency_changed: say(
    "The functional currency was being changed. Try again in a moment; it's safe to retry.",
  ),
  functional_currency_lock_timeout: say(
    "The functional currency was being changed. Try again in a moment; it's safe to retry.",
  ),
  functional_currency_unavailable: say(
    'Your organisation has no functional currency. Ask an administrator to set the base currency.',
  ),
  posting_request_conflict: say('These opening balances were already posted. Refresh to see them.'),
};

const content = (suffix = ''): Failures =>
  Object.fromEntries(
    Object.entries(CONTENT).map(([code, message]) => [code, say(`${message}${suffix}`)]),
  );

const REASONS: Failures = { reason_too_long: onField('reason', REASON_TOO_LONG) };

const NOT_PENDING = say(
  'These opening balances are no longer waiting for approval. Refresh to see their status.',
);
const SELF_APPROVAL = say('You prepared these opening balances, so someone else must decide.');

export type OpeningTransition =
  'submit' | 'withdraw' | 'approve' | 'reject' | 'cancel' | 'cancelStranded' | 'reverse';

const CHANGED_BEFORE_DECIDING = say(
  'These opening balances changed after you opened this page. Refresh and check them before you decide.',
);

export const TRANSITION_FAILURES: Readonly<Record<OpeningTransition, Failures>> = {
  submit: {
    ...COMMON,
    ...content(),
    ...DRAFT,
    opening_batch_not_the_maker: say('Only the person who created this draft can submit it.'),
    opening_batch_not_editable: say(
      'These opening balances are no longer a draft. Refresh to see their status.',
    ),
    opening_batch_stale: say(
      'These opening balances changed after you opened this page. Refresh, check them, then submit again.',
    ),
  },
  withdraw: {
    ...COMMON,
    opening_batch_not_the_maker: say(
      'Only the person who prepared these opening balances can withdraw them.',
    ),
    opening_batch_transition_not_allowed: NOT_PENDING,
    opening_batch_stale: say(
      'These opening balances changed after you opened this page. Refresh, then withdraw them again.',
    ),
  },
  approve: {
    ...COMMON,
    ...content(' You can reject the batch so its maker can correct it.'),
    ...ENGINE,
    ...REASONS,
    business_date_unavailable: say(NO_BUSINESS_DATE),
    organisation_not_postable: say(CONTENT.organisation_not_postable ?? ''),
    opening_batch_transition_not_allowed: NOT_PENDING,
    opening_batch_self_approval: SELF_APPROVAL,
    opening_batch_stale: CHANGED_BEFORE_DECIDING,
  },
  reject: {
    ...COMMON,
    ...REASONS,
    opening_reject_reason_required: onField('reason', REASON_MIN),
    opening_batch_transition_not_allowed: NOT_PENDING,
    opening_batch_self_approval: SELF_APPROVAL,
    opening_batch_stale: CHANGED_BEFORE_DECIDING,
  },
  cancel: {
    ...COMMON,
    ...DRAFT,
    ...REASONS,
    opening_batch_not_the_maker: say('Only the person who created this draft can cancel it.'),
  },
  cancelStranded: {
    ...COMMON,
    draft_cancel_reason_required: onField('reason', REASON_MIN),
    draft_cancel_reason_too_long: onField('reason', REASON_TOO_LONG),
    opening_batch_transition_not_allowed: say(
      'Only a draft can be cancelled. Refresh to see the status.',
    ),
  },
  reverse: {
    ...COMMON,
    ...ENGINE,
    ...REASONS,
    opening_reversal_reason_required: onField('reason', REASON_MIN),
    opening_batch_transition_not_allowed: say(
      'Only posted opening balances can be reversed. Refresh to see the status.',
    ),
    opening_batch_self_reversal: say(
      'You approved these opening balances, so someone else must reverse them.',
    ),
    opening_after_first_journal: say(
      "Other journals have been posted since, so the opening balances can't be reversed any more. Record a manual journal to correct them.",
    ),
    fiscal_period_not_found: say('No fiscal period covers the opening date any more.'),
    fiscal_period_not_yet_open: say("The opening date's fiscal period isn't open yet."),
    fiscal_period_closed: say(
      "The opening date's fiscal period is closed. It has to be reopened before the opening balances can be reversed.",
    ),
    fiscal_period_locked: say(
      "The opening date's fiscal period is locked, so the opening balances can't be reversed.",
    ),
    'shares.reversal_exceeds_balance': say(
      "A member has fewer shares now than they opened with, so the opening balances can't be reversed any more.",
    ),
    'deposits.reversal_exceeds_balance': say(
      "An account no longer has the money it opened with, or it is pledged, so the opening balances can't be reversed any more.",
    ),
    'lending.opening_loan_moved': say(
      "A loan has been paid, charged or changed since it was opened, so the opening balances can't be reversed any more.",
    ),
    branch_not_postable: say(
      "One of the branches isn't active, so its journal can't be reversed. Activate the branch first.",
    ),
    account_not_postable: say(
      "One of the accounts can't take postings any more, so its journal can't be reversed. Activate the account first.",
    ),
    inter_branch_account_missing: say(
      'There is no active account with the inter-branch designation. Set one up in the chart of accounts first.',
    ),
    organisation_not_postable: say(CONTENT.organisation_not_postable ?? ''),
  },
};
