'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import {
  addPeriodFormSchema,
  fiscalYearFromForm,
  type FiscalYearFormValues,
} from './fiscal-form-schema';
import { REASON_REQUIRED, type PeriodAction, type RequestDecision } from './fiscal-rules';

const FISCAL_YEARS = '/api/v1/accounting/fiscal-years';
const FISCAL_PERIODS = '/api/v1/accounting/fiscal-periods';
const CLOSE_REQUESTS = '/api/v1/accounting/fiscal-period-close-requests';
const YEARS_RECORD = '/accounting/fiscal';
const PREFIX = 'accounting.';

const idempotencyKey = z.uuid();

// Close, request close, reopen, lock and reject take a reason (contract C.2).
const REASON_MIN = 'Give a reason of at least 3 characters.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
const reasonOptional = z.string().trim().max(500, REASON_TOO_LONG).optional();
const reasonRequired = z
  .string({ error: REASON_MIN })
  .trim()
  .min(3, REASON_MIN)
  .max(500, REASON_TOO_LONG);

/** A checkbox as the browser sends it ('on' when ticked) or as a boolean; absent is false. */
const checkbox = z
  .union([z.boolean(), z.enum(['true', 'on', 'false'])])
  .optional()
  .transform((value) => value === true || value === 'true' || value === 'on');

const CHECK_FIELDS = 'Check the highlighted fields and try again.';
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

const reasonField = (message: string): Named => onField('reason', message);

/**
 * Replaces the generic status message with the named one for a known problem code. The backend
 * sends the code with its `accounting.` prefix or, from other paths, without it: both name the same
 * failure. A code not in the table keeps its generic message.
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

/**
 * A reducer's rule (AGENTS.md): a redirect or notFound keeps propagating; anything else becomes a
 * safe failure, so the dialog keeps its typed input and its idempotency key.
 */
async function settle(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, formError: UNEXPECTED, fieldErrors: {}, code: null, requestId: null };
  }
}

const UNEXPECTED_RESULT: ActionResult = {
  ok: false,
  formError: UNEXPECTED,
  fieldErrors: {},
  code: null,
  requestId: null,
};

// --- Readiness (C.5) and state (C.6) causes ---------------------------------------------------

/** The causes a close and a close approval share (C.5); the not-ended sentence differs per action. */
const READINESS_COMMON: Failures = {
  fiscal_period_previous_not_closed: {
    formError: 'An earlier period is still open. Close it first.',
  },
  fiscal_period_pending_manual_journals: {
    formError:
      'Manual journals in this period are still drafts or awaiting approval. Post or cancel them first.',
  },
  // No screen resolves a break until a product module brings a sub-ledger, so none is promised.
  fiscal_period_reconciliation_break: {
    formError:
      "A control account doesn't agree with its sub-ledger, so this period can't be closed. The app can't clear the difference yet. Contact support.",
  },
  fiscal_period_trial_balance_unbalanced: {
    formError: "This period's trial balance doesn't balance. Correct it before closing.",
  },
  business_date_unavailable: {
    formError: "The organisation's business date can't be read right now. Try again in a moment.",
  },
  fx_revaluation_not_current: {
    formError:
      "This period's FX revaluation is missing or out of date. Open FX revaluation on the period and run it first.",
  },
  fx_revaluation_closing_rate_missing: {
    formError:
      'An approved closing exchange rate for the last day of this period is missing. FX revaluation on the period shows which currencies need one.',
  },
  // The year's final period closes the year (platform ADR 0059).
  fiscal_year_has_open_period: {
    formError:
      'This is the last period of the fiscal year, and another period of the year is still open. Close every other period first.',
  },
  retained_earnings_account_missing: {
    formError:
      'This is the last period of the fiscal year, and closing it needs an active account with the Retained earnings designation. Set one up in the chart of accounts first.',
  },
  year_end_close_scope_too_large: {
    formError:
      'More than 2,000 income and expense accounts in one branch need closing, which is more than the platform allows. Contact support.',
  },
};

const CLOSE_READINESS: Failures = {
  ...READINESS_COMMON,
  fiscal_period_not_ended: {
    formError:
      "This period hasn't ended yet. Tick “Close before the period ends” to close it early.",
  },
};

const APPROVE_READINESS: Failures = {
  ...READINESS_COMMON,
  fiscal_period_not_ended: {
    formError: "This period hasn't ended, and the request didn't ask to close it early.",
  },
};

/** The causes every period transition shares (C.6), the reason's among them. */
const STATE_COMMON: Failures = {
  fiscal_period_not_found: {
    formError: 'This period no longer exists. Go back to the fiscal calendar.',
  },
  fiscal_period_already_in_state: {
    formError: 'This period is already in that state. Refresh to see it.',
  },
  fiscal_period_state_change_failed: {
    formError: 'The period changed while you were working. Refresh and try again.',
  },
  fiscal_period_locked: { formError: "This period is locked and can't change." },
  fiscal_period_transition_not_allowed: {
    formError: "This period can't take this change in its current status. Refresh and check.",
  },
  fiscal_period_reason_required: reasonField('Give a reason.'),
  fiscal_period_close_reason_too_long: reasonField(REASON_TOO_LONG),
  reason_too_long: reasonField(REASON_TOO_LONG),
  fiscal_period_lock_timeout: {
    formError: "The period is busy with postings. Try again in a moment; it's safe to retry.",
  },
  system_actor_refused: { formError: "A system account can't make this change." },
};

type PeriodVerb = 'open' | 'close' | 'close-requests' | 'reopen' | 'lock';

/**
 * A Server Action argument comes from the client, so the URL verb is re-derived here from fixed
 * literals (CodeQL SSRF): a value outside the set yields no verb, and no request is made.
 */
function periodVerb(action: PeriodAction): PeriodVerb | null {
  switch (action) {
    case 'open':
      return 'open';
    case 'close':
      return 'close';
    case 'requestClose':
      return 'close-requests';
    case 'reopen':
      return 'reopen';
    case 'lock':
      return 'lock';
    default:
      return null;
  }
}

/** The body each period action sends (C.2): nothing for open, the reason for the rest. */
function periodBody(
  action: PeriodAction,
  input: { reason?: string; closeBeforePeriodEnd: boolean },
): Record<string, unknown> {
  switch (action) {
    case 'open':
      return {};
    case 'close':
    case 'requestClose':
      return { reason: input.reason, close_before_period_end: input.closeBeforePeriodEnd };
    case 'reopen':
    case 'lock':
      return { reason: input.reason };
    default:
      return {};
  }
}

const PERIOD_FAILURES: Record<PeriodAction, Failures> = {
  open: { ...STATE_COMMON },
  close: {
    ...STATE_COMMON,
    ...CLOSE_READINESS,
    fiscal_period_close_requires_approval: {
      formError: 'Your organisation closes periods by request and approval. Use Request close.',
    },
    fiscal_period_close_request_pending: {
      formError:
        'A close request for this period is waiting for a decision. Approve, reject or withdraw it first.',
    },
  },
  requestClose: {
    ...STATE_COMMON,
    fiscal_period_close_request_pending: {
      formError:
        'A close request for this period is waiting for a decision. Approve, reject or withdraw it first.',
    },
  },
  reopen: {
    ...STATE_COMMON,
    fiscal_period_self_approval: {
      formError: 'You closed this period, so a different person must reopen it.',
    },
    fiscal_year_closed: {
      formError: "This fiscal year is closed. Reopen the year's last period first.",
    },
    fiscal_year_followed_by_closed_year: {
      formError:
        'A later fiscal year already has closed periods. Reopen those first, latest first.',
    },
    fiscal_year_appropriated: {
      formError:
        "This fiscal year's surplus has been appropriated. Reverse the appropriation first.",
    },
    forbidden: { formError: 'Reopening a period needs the reopen permission.' },
  },
  lock: {
    ...STATE_COMMON,
    fiscal_period_self_approval: {
      formError: 'You closed this period, so a different person must lock it.',
    },
    forbidden: { formError: 'Locking a period needs the lock permission.' },
  },
};

/** The request decisions' verb, from fixed literals (the same rule as `periodVerb`). */
function decisionVerb(decision: RequestDecision): 'approve' | 'reject' | 'withdraw' | null {
  switch (decision) {
    case 'approve':
      return 'approve';
    case 'reject':
      return 'reject';
    case 'withdraw':
      return 'withdraw';
    default:
      return null;
  }
}

const REQUEST_STATE: Failures = {
  fiscal_period_close_request_not_found: {
    formError: 'This close request no longer exists. Refresh the period.',
  },
  fiscal_period_close_request_not_pending: {
    formError: 'This request has already been decided or withdrawn. Refresh the period.',
  },
};

/** The state causes every decision can meet, as the transitions do (they run under the same period
 * lock and accountable-actor check): the period went away, changed underneath, or is busy. */
const DECISION_COMMON: Failures = {
  fiscal_period_not_found: STATE_COMMON.fiscal_period_not_found,
  fiscal_period_state_change_failed: STATE_COMMON.fiscal_period_state_change_failed,
  fiscal_period_lock_timeout: STATE_COMMON.fiscal_period_lock_timeout,
  system_actor_refused: STATE_COMMON.system_actor_refused,
};

const DECISION_FAILURES: Record<RequestDecision, Failures> = {
  approve: {
    ...DECISION_COMMON,
    fiscal_period_transition_not_allowed: STATE_COMMON.fiscal_period_transition_not_allowed,
    ...REQUEST_STATE,
    ...APPROVE_READINESS,
    fiscal_period_locked: { formError: "This period is locked and can't change." },
    fiscal_period_close_self_approval: {
      formError: 'You asked for this close, so a different person must approve it.',
    },
  },
  reject: {
    ...DECISION_COMMON,
    ...REQUEST_STATE,
    fiscal_period_reason_required: reasonField('Give a reason.'),
    fiscal_period_close_reason_too_long: reasonField(REASON_TOO_LONG),
    reason_too_long: reasonField(REASON_TOO_LONG),
    fiscal_period_close_self_approval: {
      formError: 'You asked for this close, so a different person must reject it.',
    },
  },
  withdraw: {
    ...DECISION_COMMON,
    ...REQUEST_STATE,
    fiscal_period_close_not_the_requester: {
      formError: 'Only the person who asked for this close can withdraw it.',
    },
  },
};

const CREATE_YEAR_FAILURES: Failures = {
  fiscal_year_code_taken: onField('code', 'That fiscal year code is already in use.'),
  fiscal_year_not_statutory: {
    formError:
      "These dates don't fit the financial year your regulatory pack sets. The year must end the day before the pack's start date. A week pattern can't be used, and only a first or transition year may be shorter.",
  },
  fiscal_year_overlaps: { formError: 'These dates overlap another fiscal year.' },
  fiscal_calendar_conflict: {
    formError: 'Another change to the fiscal calendar happened at the same time. Try again.',
  },
  fiscal_year_identity_invalid: {
    formError: 'Give a code of 1 to 32 characters and a name of 1 to 100.',
  },
  fiscal_calendar_bounds_invalid: {
    formError: "The year's dates aren't valid: the end must come after the start.",
  },
  fiscal_calendar_period_count_invalid: {
    formError: 'A fiscal year has between 1 and 53 periods.',
  },
  fiscal_period_not_contiguous: onField(
    'periods',
    'Each period must start the day after the one before it ends.',
  ),
  fiscal_period_too_long: { formError: 'A period can be at most 366 days.' },
  fiscal_year_too_long: { formError: 'A fiscal year can be at most 371 days.' },
  fiscal_period_name_invalid: onField('periods', 'Give each period a name of 1 to 100 characters.'),
  fiscal_period_outside_year: { formError: 'Every period must fall inside the fiscal year.' },
};

const ADD_PERIOD_FAILURES: Failures = {
  fiscal_period_not_found: { formError: 'This fiscal year no longer exists.' },
  fiscal_calendar_conflict: {
    formError: 'Another change to the fiscal calendar happened at the same time. Try again.',
  },
  fiscal_period_not_contiguous: onField(
    'startDate',
    'The next period must start the day after the last one ends.',
  ),
  fiscal_period_outside_year: onField('endDate', 'The period must end inside the fiscal year.'),
  fiscal_period_too_long: onField('endDate', 'A period can be at most 366 days.'),
  fiscal_period_name_invalid: onField('name', 'Give a name of 1 to 100 characters.'),
  fiscal_calendar_period_count_invalid: { formError: 'This year already has 53 periods.' },
};

// --- Create a year ---------------------------------------------------------------------------

/** The only part of the 201 body creation needs: the new year's id, to open its record. */
const createdYearSchema = z.object({ id: uuidSchema });

const createYearInput = z.intersection(fiscalYearFromForm, z.object({ idempotencyKey }));

/** The layout for the kind chosen; only the fields that kind uses are sent (R9). */
function layoutBody(input: FiscalYearFormValues): Record<string, unknown> {
  switch (input.kind) {
    case 'CALENDAR_MONTHS':
      return {
        kind: input.kind,
        start_year: Number(input.startYear),
        start_month: Number(input.startMonth),
      };
    case 'WEEK_PATTERN':
      return {
        kind: input.kind,
        start_date: toWireDate(input.startDate),
        pattern: input.pattern,
        fifty_third_week: input.fiftyThirdWeek,
      };
    case 'EXPLICIT':
      return {
        kind: input.kind,
        periods: input.periods.map((row) => ({
          start_date: toWireDate(row.startDate),
          end_date: toWireDate(row.endDate),
          ...(row.name ? { name: row.name } : {}),
        })),
      };
    case 'UNDIVIDED':
      return {
        kind: input.kind,
        start_date: toWireDate(input.startDate),
        end_date: toWireDate(input.endDate),
      };
  }
}

/** POST /fiscal-years (`fiscal_period.open`): the year is read back, then its record opens. */
export async function createFiscalYearAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createYearInput, formData, async (input) => {
      const created = createdYearSchema.parse(
        await apiPost(
          FISCAL_YEARS,
          { code: input.code, name: input.name, layout: layoutBody(input) },
          input.idempotencyKey,
        ),
      );
      // Rethrown by runServerAction (unstable_rethrow): the client opens the new year.
      redirect(`${YEARS_RECORD}/${created.id}`);
    });
    return namedFailure(result, CREATE_YEAR_FAILURES);
  });
}

// --- Add a period -----------------------------------------------------------------------------

const addPeriodInput = z.intersection(
  addPeriodFormSchema,
  z.object({ idempotencyKey, yearId: uuidSchema }),
);

/** POST /fiscal-years/{id}/periods (`fiscal_period.open`): the next slot of the year. */
export async function addFiscalPeriodAction(
  yearId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('yearId', yearId);
  return settle(async () => {
    const result = await runServerAction(addPeriodInput, formData, async (input) => {
      await apiPost(
        `${FISCAL_YEARS}/${input.yearId}/periods`,
        {
          name: input.name,
          start_date: toWireDate(input.startDate),
          end_date: toWireDate(input.endDate),
        },
        input.idempotencyKey,
      );
      // Before the redirect, so the year record shows the new period.
      refresh();
      redirect(`${YEARS_RECORD}/${input.yearId}`);
    });
    return namedFailure(result, ADD_PERIOD_FAILURES);
  });
}

// --- Period transitions and close-request decisions -----------------------------------------

/**
 * Open, close, request close, reopen or lock a period. The path takes the verb from `periodVerb`
 * and the id from the parsed value; the reason and the close-before-end checkbox are read only
 * for the actions that carry them.
 */
export async function periodTransitionAction(
  periodId: string,
  action: PeriodAction,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('periodId', periodId);
  const verb = periodVerb(action);
  if (verb === null) return UNEXPECTED_RESULT;
  return settle(async () => {
    const input = z.object({
      idempotencyKey,
      periodId: uuidSchema,
      reason: REASON_REQUIRED.includes(action) ? reasonRequired : reasonOptional,
      closeBeforePeriodEnd: checkbox,
    });
    const result = await runServerAction(input, formData, (value) =>
      apiPost(
        `${FISCAL_PERIODS}/${value.periodId}/${verb}`,
        periodBody(action, value),
        value.idempotencyKey,
      ),
    );
    return namedFailure(result, PERIOD_FAILURES[action]);
  });
}

/**
 * Approve, reject or withdraw a close request (`/fiscal-period-close-requests/{id}/{decision}`).
 * Approve and withdraw send nothing; reject sends its reason.
 */
export async function closeRequestDecisionAction(
  requestId: string,
  decision: RequestDecision,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('requestId', requestId);
  const verb = decisionVerb(decision);
  if (verb === null) return UNEXPECTED_RESULT;
  return settle(async () => {
    const input = z.object({
      idempotencyKey,
      requestId: uuidSchema,
      reason: REASON_REQUIRED.includes(decision) ? reasonRequired : reasonOptional,
    });
    const result = await runServerAction(input, formData, (value) =>
      apiPost(
        `${CLOSE_REQUESTS}/${value.requestId}/${verb}`,
        decision === 'reject' ? { reason: value.reason } : {},
        value.idempotencyKey,
      ),
    );
    return namedFailure(result, DECISION_FAILURES[decision]);
  });
}
