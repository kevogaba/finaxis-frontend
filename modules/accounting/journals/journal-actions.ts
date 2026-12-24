'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { AUTHORITY_LIMIT_EXCEEDED_MESSAGE } from '@/lib/api/problem';
import { apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import { canReadRates } from '../exchange-rates/rate-rules';
import { manualJournalSummarySchema } from './journal-contract';
import { journalFormSchemaFor, journalFromForm } from './journal-form-schema';
import { REASON_REQUIRED, type JournalAction } from './journal-rules';

const MANUAL_JOURNALS = '/api/v1/accounting/manual-journals';
const RECORDS = '/accounting/manual-journals';
const PREFIX = 'accounting.';

const idempotencyKey = z.uuid();

// Cancel takes an optional reason; reject and cancel-stranded need one.
const REASON_MIN = 'Give a reason of at least 3 characters.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
const reasonOptional = z.string().trim().max(500, REASON_TOO_LONG).optional();
const reasonRequired = z
  .string({ error: REASON_MIN })
  .trim()
  .min(3, REASON_MIN)
  .max(500, REASON_TOO_LONG);

const CHECK_FIELDS = 'Check the highlighted fields and try again.';
const CONCURRENT = 'This journal changed while you were working. Refresh and try again.';
const NOT_IN_STATE =
  "This journal can't take this change in its current status. Refresh and check.";
const UNEXPECTED = 'Something went wrong. Try again in a moment.';

/** A named failure: a sentence for the form, and the field a cause belongs to, when there is one. */
interface Named {
  formError: string;
  fieldErrors?: Partial<Record<string, string>>;
}
/** Keyed by the problem code without its `accounting.` prefix. */
type Failures = Partial<Record<string, Named>>;

const onField = (field: string, message: string): Named => ({
  formError: CHECK_FIELDS,
  fieldErrors: { [field]: message },
});

/**
 * Replaces the generic status message with the named one for a known problem code. The backend
 * sends the code with its `accounting.` prefix or, from other paths, without it: both name the
 * same failure. A code not in the table keeps its generic message.
 */
function namedFailure(result: ActionResult, failures: Failures): ActionResult {
  if (result.ok || result.code === null) return result;
  const bare = result.code.startsWith(PREFIX) ? result.code.slice(PREFIX.length) : result.code;
  if (!Object.hasOwn(failures, bare)) return result;
  const named = failures[bare];
  if (named === undefined) return result;
  return {
    ...result,
    formError: named.formError,
    fieldErrors: { ...result.fieldErrors, ...named.fieldErrors },
  };
}

/** The causes a create, an amend, a submit and an approve share (D.6, E.4), on the lines. */
const LINE_CAUSES: Failures = {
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

const CREATE_FAILURES: Failures = {
  ...LINE_CAUSES,
  exchange_rate_required: onField(
    'lines',
    "Give both the rate and the functional amount for a foreign-currency line, or neither while it's a draft.",
  ),
  manual_journal_reason_required: { formError: 'Give the journal a title and a reason.' },
  manual_journal_external_reference_invalid: onField(
    'externalReference',
    'Give a reference of 1 to 100 characters, or leave it blank.',
  ),
  branch_not_in_organisation: {
    formError:
      "Your selected branch doesn't belong to this organisation. Select your branch again.",
  },
  functional_currency_unavailable: {
    formError:
      "Your organisation has no functional currency yet, so journals can't be recorded. Ask an administrator to set the base currency.",
  },
};

const EDIT_FAILURES: Failures = {
  ...CREATE_FAILURES,
  manual_journal_not_found: {
    formError: 'This journal no longer exists. Go back to manual journals.',
  },
  manual_journal_not_editable: {
    formError: "This journal is no longer a draft, so it can't be edited. Refresh to see it.",
  },
  manual_journal_stale: {
    formError:
      'Someone changed this draft after you opened it. Reload it and make your changes again.',
  },
  manual_journal_not_the_maker: {
    formError: 'Only the person who created this draft can edit it.',
  },
};

const reasonField = (message: string): Named => onField('reason', message);

/** The causes every transition shares, the reason's among them. */
const TRANSITION_COMMON: Failures = {
  manual_journal_not_found: {
    formError: 'This journal no longer exists. Go back to manual journals.',
  },
  manual_journal_transition_not_allowed: { formError: NOT_IN_STATE },
  manual_journal_stale: { formError: CONCURRENT },
  reason_too_long: reasonField(REASON_TOO_LONG),
  system_actor_refused: { formError: "A system account can't make this change." },
};

/** A transition the dialog can send. `edit` is a form, not a transition. */
type JournalTransition = Exclude<JournalAction, 'edit'>;

/**
 * A Server Action argument comes from the client, so the verb that reaches the URL is re-derived
 * from fixed literals rather than checked and passed on: only these five can ever be sent.
 */
function journalVerb(
  action: string,
): 'submit' | 'approve' | 'reject' | 'cancel' | 'cancel-stranded' | null {
  switch (action) {
    case 'submit':
      return 'submit';
    case 'approve':
      return 'approve';
    case 'reject':
      return 'reject';
    case 'cancel':
      return 'cancel';
    case 'cancelStranded':
      return 'cancel-stranded';
    default:
      return null;
  }
}

const APPROVE_LINE_CAUSES: Failures = {
  ...LINE_CAUSES,
  exchange_rate_required: onField(
    'lines',
    'Every foreign-currency line needs its exchange rate before the journal can be submitted. Edit the draft to add them.',
  ),
  settlement_carrying_value_zero: onField(
    'lines',
    "A line can't settle at the carrying value, because the balance it settles is carried at zero. Clear that option on the line.",
  ),
};

const TRANSITION_FAILURES: Record<JournalTransition, Failures> = {
  submit: {
    ...TRANSITION_COMMON,
    ...APPROVE_LINE_CAUSES,
    manual_journal_not_the_maker: {
      formError: 'Only the person who created this draft can submit it.',
    },
    fx_rounding_line_invalid: {
      formError: 'The FX rounding line carries more than rounding. Correct the draft.',
    },
  },
  approve: {
    ...TRANSITION_COMMON,
    ...APPROVE_LINE_CAUSES,
    manual_journal_self_approval: {
      formError: 'You created or submitted this journal, so a different person must approve it.',
    },
    manual_journal_branch_mismatch: {
      formError: 'This journal belongs to a branch. Select that branch, then approve it.',
    },
    // The bare `forbidden` is the route gate's refusal and the break-glass one alike (the backend
    // sends the same code for both), so it names neither: the prior-period cause is shown by the
    // record's disabled Approve reason, from the journal's own date (journal-rules).
    forbidden: {
      formError: "You don't have permission to approve this journal.",
    },
    posting_date_in_future: {
      formError:
        "The posting date is after today's business date. Reject the journal so its maker can change the date.",
    },
    // ADR 0060 W5: the approver's limit on the journal's functional debit total (no amount named).
    authority_limit_exceeded: { formError: AUTHORITY_LIMIT_EXCEEDED_MESSAGE },
    transaction_date_in_future: {
      formError:
        'The transaction date is in the future. Reject the journal so its maker can change it.',
    },
    business_date_not_open: {
      formError:
        "Today's business date isn't open for posting yet. Try again once the day is open.",
    },
    business_date_unavailable: {
      formError:
        "The organisation's business date can't be read right now. Try again in a moment; it's safe to retry.",
    },
    fiscal_period_not_found: {
      formError:
        'No fiscal period covers the posting date. Add the period in the fiscal calendar first.',
    },
    fiscal_period_not_yet_open: {
      formError: "The posting date's fiscal period hasn't been opened yet.",
    },
    fiscal_period_closed: { formError: "The posting date's fiscal period is closed." },
    fiscal_period_locked: { formError: "The posting date's fiscal period is locked." },
    organisation_not_postable: { formError: "Your organisation can't take postings right now." },
    branch_not_postable: { formError: "The journal's branch can't take postings right now." },
    context_mismatch: {
      formError: 'Your session changed while you were working. Refresh and try again.',
    },
    control_account_reference_required: {
      formError:
        "A line on a control account needs its sub-ledger reference; control accounts can't take manual entries.",
    },
    journal_total_too_large: { formError: "This journal's total is too large to post." },
    functional_currency_changed: {
      formError:
        "The functional currency was being changed. Try again in a moment; it's safe to retry.",
    },
    functional_currency_lock_timeout: {
      formError:
        "The functional currency was being changed. Try again in a moment; it's safe to retry.",
    },
    journal_sequence_missing: {
      formError: "Journal numbering isn't set up for your organisation. Contact support.",
    },
    posting_request_conflict: {
      formError: 'This journal was already posted with different content. Refresh to see it.',
    },
    posting_retries_exhausted: {
      formError: "The ledger was busy. Try again; it's safe to retry.",
    },
  },
  reject: {
    ...TRANSITION_COMMON,
    manual_journal_reason_required: reasonField('Give a reason.'),
  },
  cancel: {
    ...TRANSITION_COMMON,
    manual_journal_not_the_maker: {
      formError:
        'Only the person who created this draft can cancel it. Someone with the stranded-draft permission can cancel it for them.',
    },
  },
  cancelStranded: {
    ...TRANSITION_COMMON,
    forbidden: {
      formError: "Cancelling someone else's draft needs the stranded-draft permission.",
    },
    draft_cancel_reason_required: reasonField('Give a reason.'),
    draft_cancel_reason_too_long: reasonField(REASON_TOO_LONG),
  },
};

/**
 * A reducer's rule: a redirect or notFound keeps propagating; anything else becomes a safe
 * failure, so the dialog keeps its typed input and its idempotency key.
 */
async function settle(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, formError: UNEXPECTED, fieldErrors: {}, code: null, requestId: null };
  }
}

/** A form's blank value as none (absent from a create body, or the wire's explicit null). */
function blankAsUndefined(value: string): string | undefined {
  return value === '' ? undefined : value;
}

/** A form's blank date as the wire's explicit null, or an ISO date as a wire `dd-MM-yyyy` date. */
function wireDateOrNull(value: string): string | null {
  return value === '' ? null : toWireDate(value);
}

const createInput = z.preprocess(
  journalFromForm,
  z.object({ idempotencyKey }).and(journalFormSchemaFor(null)),
);

type JournalInput = z.output<typeof createInput>;
type JournalLine = JournalInput['lines'][number];

/** One line on the wire (contract D.3): a blank narrative or rate pair is absent, not sent blank. */
function lineBody(line: JournalLine): Record<string, unknown> {
  const narrative = blankAsUndefined(line.narrative ?? '');
  const rate = blankAsUndefined(line.rate);
  const functionalAmount = blankAsUndefined(line.functionalAmount);
  return {
    side: line.side,
    account_id: line.accountId,
    amount: line.amount,
    currency_code: line.currencyCode,
    ...(narrative === undefined ? {} : { narrative }),
    ...(rate === undefined ? {} : { functional_per_unit_rate: rate }),
    ...(functionalAmount === undefined ? {} : { functional_amount: functionalAmount }),
    ...(line.settlesAtCarrying ? { settles_at_carrying: true } : {}),
  };
}

/**
 * POST /manual-journals (`journal.create_manual`): no `branch_id`, so the platform applies the
 * session's branch (R3). The record opens on the created journal.
 */
export async function createManualJournalAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createInput, formData, async (input) => {
      const body: Record<string, unknown> = {
        title: input.title,
        narrative: input.narrative,
        ...(blankAsUndefined(input.externalReference) === undefined
          ? {}
          : { external_reference: input.externalReference }),
        ...(blankAsUndefined(input.transactionDate) === undefined
          ? {}
          : { transaction_date: wireDateOrNull(input.transactionDate) }),
        ...(blankAsUndefined(input.valueDate) === undefined
          ? {}
          : { value_date: wireDateOrNull(input.valueDate) }),
        ...(blankAsUndefined(input.postingDate) === undefined
          ? {}
          : { posting_date: wireDateOrNull(input.postingDate) }),
        lines: input.lines.map(lineBody),
      };
      const created = manualJournalSummarySchema.parse(
        await apiPost(MANUAL_JOURNALS, body, input.idempotencyKey),
      );
      // Rethrown by runServerAction (unstable_rethrow): the client opens the new record.
      redirect(`${RECORDS}/${created.id}`);
    });
    return namedFailure(result, CREATE_FAILURES);
  });
}

const amendInput = z.preprocess(
  journalFromForm,
  z
    .object({
      idempotencyKey,
      journalId: uuidSchema,
      rowVersion: z.coerce.number().int().min(0),
    })
    .and(journalFormSchemaFor(null)),
);

/**
 * PATCH /manual-journals/{id} (`journal.create_manual`), R12's body: the row version the edit page
 * read, the header, and the whole line set. Blank optional fields are explicit nulls (they clear).
 * Never `branch_id` (R3) and never a field the contract does not declare.
 */
export async function amendManualJournalAction(
  journalId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('journalId', journalId);
  return settle(async () => {
    const result = await runServerAction(amendInput, formData, async (input) => {
      const body = {
        row_version: input.rowVersion,
        title: input.title,
        narrative: input.narrative,
        external_reference: blankAsUndefined(input.externalReference) ?? null,
        transaction_date: wireDateOrNull(input.transactionDate),
        value_date: wireDateOrNull(input.valueDate),
        posting_date: wireDateOrNull(input.postingDate),
        lines: input.lines.map(lineBody),
      };
      await apiPatch(`${MANUAL_JOURNALS}/${input.journalId}`, body, input.idempotencyKey);
      // Before the redirect, as updateAccountAction does: the record shows the new values.
      refresh();
      redirect(`${RECORDS}/${input.journalId}`);
    });
    return namedFailure(result, EDIT_FAILURES);
  });
}

const transitionInput = (action: JournalTransition) =>
  z.object({
    idempotencyKey,
    journalId: uuidSchema,
    reason: REASON_REQUIRED.includes(action) ? reasonRequired : reasonOptional,
  });

/**
 * The two reference-rate refusals of a submit or an approve (ADR 0054). Someone who can see the
 * exchange rates is told to fix it there; anyone else is told whom to ask. The platform doesn't say
 * which line, currency or reference it judged, so neither does the message.
 */
async function rateCheckFailure(code: string, action: JournalTransition): Promise<string | null> {
  const outside = code.endsWith('exchange_rate_outside_tolerance');
  if (!outside && !code.endsWith('exchange_rate_reference_missing')) return null;
  const selected = await getCurrentContextProfile();
  const seesRates =
    selected.kind === 'resolved' && canReadRates(permissionHolder(selected.profile));
  if (!outside) {
    return `There is no approved daily rate recent enough to check a line's exchange rate against. ${
      seesRates
        ? 'Get one approved under Exchange rates, then try again.'
        : 'Ask someone who manages exchange rates to add one, then try again.'
    }`;
  }
  const correct =
    action === 'approve'
      ? 'Reject the journal so its maker can correct the rate.'
      : 'Edit the draft to correct the rate.';
  return `A line's exchange rate is too far from the approved rate for its currency. ${correct} ${
    seesRates
      ? 'If the approved rate is wrong, propose a correction under Exchange rates.'
      : 'If the approved rate looks wrong, ask someone who manages exchange rates.'
  }`;
}

/**
 * Submit, approve, reject, cancel or cancel stranded (`POST /manual-journals/{id}/{verb}`). The
 * body carries only the reason, or nothing when there is none; the key is the dialog's own.
 */
export async function journalTransitionAction(
  journalId: string,
  action: JournalTransition,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('journalId', journalId);
  const verb = journalVerb(action);
  if (verb === null) {
    return { ok: false, formError: UNEXPECTED, fieldErrors: {}, code: null, requestId: null };
  }
  return settle(async () => {
    const result = await runServerAction(transitionInput(action), formData, (value) =>
      apiPost(
        `${MANUAL_JOURNALS}/${value.journalId}/${verb}`,
        value.reason ? { reason: value.reason } : {},
        value.idempotencyKey,
      ),
    );
    if (!result.ok && result.code !== null) {
      const formError = await rateCheckFailure(result.code, action);
      if (formError !== null) return { ...result, formError };
    }
    const named = namedFailure(result, TRANSITION_FAILURES[action]);
    // The confirm dialogs have no lines to mark, so a message about the lines is the form's own.
    return !named.ok && named.fieldErrors.lines !== undefined
      ? { ...named, formError: named.fieldErrors.lines }
      : named;
  });
}
