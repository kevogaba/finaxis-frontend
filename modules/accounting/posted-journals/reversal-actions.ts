'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { AUTHORITY_LIMIT_EXCEEDED_MESSAGE } from '@/lib/api/problem';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import { journalReversalSchema } from './posted-contract';
import { canPostBetweenBranches, canPostPriorPeriod, canReverseJournals } from './posted-rules';

// One fixed path: the journal id is parsed by uuidSchema before it is put in the URL (R20).
const JOURNALS = '/api/v1/accounting/journals';
const PREFIX = 'accounting.';

const REASON_MIN = 'Give a reason of at least 3 characters.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
const CHECK_FIELDS = 'Check the highlighted fields and try again.';
const UNEXPECTED = 'Something went wrong. Try again in a moment.';
const REVERSAL_NOT_REVERSIBLE = "A reversal can't be reversed. Post a new journal to correct it.";
const ALREADY_REVERSED = 'This journal has already been reversed. Refresh to see its reversal.';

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

const INTER_BRANCH_NEEDED =
  'This posting covers more than one branch, so reversing it also needs the permission to post between branches. Ask someone who has it to reverse this journal.';

/**
 * Whether a 403 `forbidden` can only be the inter-branch check: the caller may still reverse, may
 * use the date they sent, and lacks `journal.post_inter_branch`. The wire doesn't say that a posting
 * covers several branches (AG-63), so this is read only once the platform has refused. A failed
 * read leaves the general sentence.
 */
async function lacksInterBranch(postingDateSent: boolean): Promise<boolean> {
  try {
    const selected = await getCurrentContextProfile();
    if (selected.kind !== 'resolved') return false;
    const holder = permissionHolder(selected.profile);
    return (
      canReverseJournals(holder) &&
      (!postingDateSent || canPostPriorPeriod(holder)) &&
      !canPostBetweenBranches(holder, selected.context.branch?.id ?? null)
    );
  } catch (error) {
    unstable_rethrow(error);
    return false;
  }
}

/**
 * The 403 `forbidden` is ambiguous (R8): the route gate, the prior-period break-glass or the
 * inter-branch permission. The last is named from what the caller holds; the others by what was
 * sent: a date entered points at the date; none entered is the permission itself.
 */
async function forbiddenFailure(postingDateSent: boolean): Promise<Named> {
  if (await lacksInterBranch(postingDateSent)) return { formError: INTER_BRANCH_NEEDED };
  if (postingDateSent) {
    return onField(
      'postingDate',
      "Dating a reversal before today's business date needs the prior-period permission. Leave the date blank to use today's.",
    );
  }
  return {
    formError: 'You no longer have permission to reverse journals. Refresh to check your access.',
  };
}

const FIELD_CAUSES: Failures = {
  reversal_reason_required: onField('reason', 'Give a reason.'),
  reversal_reason_too_long: onField('reason', REASON_TOO_LONG),
  reason_too_long: onField('reason', REASON_TOO_LONG),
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
  fiscal_period_closed: onField(
    'postingDate',
    "This date's fiscal period is closed. Choose a date in an open period, or leave it blank.",
  ),
  fiscal_period_locked: onField(
    'postingDate',
    "This date's fiscal period is locked. Choose a date in an open period, or leave it blank.",
  ),
};

const REVERSE_FAILURES: Failures = {
  ...FIELD_CAUSES,
  reversal_not_reversible: { formError: REVERSAL_NOT_REVERSIBLE },
  closing_journal_not_reversible: {
    formError:
      "A year-end closing journal can't be reversed. Reopen the year's final period and close it again.",
  },
  opening_journal_not_reversible: {
    formError:
      "An opening journal can't be reversed on its own. Reverse the whole batch from Opening balances.",
  },
  appropriation_journal_not_reversible: {
    formError:
      "A surplus appropriation journal can't be reversed on its own. Reverse the appropriation instead.",
  },
  module_journal_not_reversible: {
    formError:
      'This journal came from another module, such as shares, so it can only be reversed there.',
  },
  // ADR 0060 W5: the reverser's limit on the original's functional debit total (no amount named).
  authority_limit_exceeded: { formError: AUTHORITY_LIMIT_EXCEEDED_MESSAGE },
  journal_already_reversed: { formError: ALREADY_REVERSED },
  posting_request_conflict: { formError: ALREADY_REVERSED },
  journal_self_reversal: {
    formError: 'You posted or prepared this journal, so a different person must reverse it.',
  },
  reversal_branch_mismatch: {
    formError: 'This journal belongs to a branch. Select that branch, then reverse it.',
  },
  context_mismatch: {
    formError: 'Your session changed while you were working. Refresh and try again.',
  },
  journal_not_found: { formError: 'This journal no longer exists.' },
  account_not_postable: {
    formError:
      "An account on this journal can't take postings now, so it can't be reversed until the account is active again.",
  },
  system_actor_refused: { formError: "A system account can't reverse a journal." },
  business_date_not_open: {
    formError: "Today's business date isn't open for posting yet. Try again once the day is open.",
  },
  business_date_unavailable: {
    formError:
      "The organisation's business date can't be read right now. Try again in a moment; it's safe to retry.",
  },
  organisation_not_postable: { formError: "Your organisation can't take postings right now." },
  branch_not_postable: { formError: "The journal's branch can't take postings right now." },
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
  posting_retries_exhausted: {
    formError: "The ledger was busy. Try again; it's safe to retry.",
  },
};

/**
 * The reason, as the platform sees it: trimmed, required, 3 to 500 characters (R21). Zod 4's
 * `max` counts code points, as the platform's `AccountingControls.boundReason` does
 * (`codePointCount`), so an emoji is one character here too; a UTF-16 count would refuse 250 of them.
 */
const reasonSchema = z
  .string({ error: REASON_MIN })
  .trim()
  .min(3, REASON_MIN)
  .max(500, REASON_TOO_LONG);

function isRealIsoDate(value: string): boolean {
  try {
    toWireDate(value);
    return true;
  } catch {
    return false;
  }
}

const isoDateSchema = z.string().refine(isRealIsoDate, 'Enter a real date.');

const reversalInput = z.object({
  idempotencyKey: z.uuid(),
  journalId: uuidSchema,
  reason: reasonSchema,
  postingDate: z.union([z.literal(''), isoDateSchema]).optional(),
});

/** A reducer's rule: a redirect or notFound keeps propagating; anything else becomes a safe failure. */
async function settle(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, formError: UNEXPECTED, fieldErrors: {}, code: null, requestId: null };
  }
}

/**
 * POST /journals/{id}/reversal (`journal.reverse`, tenant-wide, R1). The body is the reason and,
 * only when one was entered, the posting date as `dd-MM-yyyy`. The dialog's own key is forwarded,
 * so a retry after a failure replays instead of repeating the reversal.
 */
export async function reverseJournalAction(
  journalId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('journalId', journalId);
  const postingDateValue = formData.get('postingDate');
  const postingDateSent = typeof postingDateValue === 'string' && postingDateValue !== '';
  return settle(async () => {
    const result = await runServerAction(reversalInput, formData, async (input) => {
      const body: Record<string, unknown> = {
        reason: input.reason,
        ...(input.postingDate ? { posting_date: toWireDate(input.postingDate) } : {}),
      };
      journalReversalSchema.parse(
        await apiPost(`${JOURNALS}/${input.journalId}/reversal`, body, input.idempotencyKey),
      );
    });
    if (!result.ok && result.code === 'forbidden') {
      return { ...result, ...(await forbiddenFailure(postingDateSent)) };
    }
    return namedFailure(result, REVERSE_FAILURES);
  });
}
