'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { glAccountSchema } from './chart-contract';
import { accountEditSchema, accountFormSchema } from './chart-form-schema';
import { REASON_REQUIRED, type AccountAction } from './chart-rules';

const ACCOUNTS = '/api/v1/accounting/gl-accounts';
const RECORDS = '/accounting/accounts';
const PREFIX = 'accounting.';

const idempotencyKey = z.uuid();

// Submit, approve and deactivate take an optional reason; reject, deactivate and cancel need one.
const REASON_MIN = 'Give a reason of at least 3 characters.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
const reasonOptional = z.string().trim().max(500, REASON_TOO_LONG).optional();
const reasonRequired = z
  .string({ error: REASON_MIN })
  .trim()
  .min(3, REASON_MIN)
  .max(500, REASON_TOO_LONG);

const CHECK_FIELDS = 'Check the highlighted fields and try again.';
const CONCURRENT = 'This account changed while you were working. Refresh and check.';
const NOT_IN_STATE =
  "This account can't take this change in its current status. Refresh and check.";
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
 * sends the code with its `accounting.` prefix (contract B.4) or, from other paths, without it:
 * both name the same failure. A code not in the table keeps its generic message.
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

/** The causes a create and an edit share (contract B.1, B.4). */
const SHARED_FAILURES: Failures = {
  gl_account_duplicate_code: onField('code', 'That account code is already in use.'),
  gl_account_designation_taken: onField(
    'designation',
    'Another account already holds this designation.',
  ),
  gl_account_balance_watch_invalid: onField(
    'balanceWatch',
    'Only a postable asset or liability account that is not a control account can be watched.',
  ),
  gl_account_designation_invalid: onField(
    'designation',
    "This account can't hold this designation. Check its class, usage, currency, balance watch, and the manual posting and monetary settings.",
  ),
  control_account_duplicate: onField(
    'controlSubledgerKind',
    'Another control account already uses this sub-ledger kind and currency.',
  ),
  control_account_invalid: onField('isControlAccount', "This account can't be a control account."),
  currency_invalid: onField(
    'currencyCode',
    "The platform can't settle in this currency. Choose another.",
  ),
  functional_currency_unavailable: onField(
    'currencyCode',
    'Choose a currency: the organisation has no functional currency.',
  ),
  profit_and_loss_account_currency_not_functional: onField(
    'currencyCode',
    'Income and expense accounts use the functional currency.',
  ),
  gl_account_monetary_class_invalid: onField(
    'isMonetary',
    'Only an asset or a liability can be monetary.',
  ),
  gl_account_invalid_parent: onField('parentAccountId', 'The parent account no longer exists.'),
  gl_account_parent_not_active: onField('parentAccountId', 'The parent account must be active.'),
  gl_account_hierarchy_cycle: onField(
    'parentAccountId',
    'That parent would make the account its own ancestor.',
  ),
  gl_account_hierarchy_too_deep: onField('parentAccountId', 'The chart allows at most six levels.'),
  gl_account_class_mismatch: onField(
    'parentAccountId',
    "A child account must have its parent's class.",
  ),
};

const CREATE_FAILURES: Failures = { ...SHARED_FAILURES };

const EDIT_FAILURES: Failures = {
  ...SHARED_FAILURES,
  gl_account_not_found: {
    formError: 'This account no longer exists. Go back to the chart and check.',
  },
  gl_account_not_the_maker: { formError: 'Only the author of a draft can change it.' },
  gl_account_not_amendable: { formError: NOT_IN_STATE },
  gl_account_stale: {
    formError: 'This account changed while you were editing it. Refresh and check.',
  },
  gl_account_position_frozen: {
    formError: "This account has a posted position, so its parent can't move. Refresh and check.",
  },
  gl_account_structurally_immutable: {
    formError: "The code or usage can't change while the account has children or posted lines.",
  },
  gl_account_monetary_flag_fixed: onField('isMonetary', "The monetary flag can't change now."),
  control_account_has_history: onField(
    'isControlAccount',
    "A control account with history can't change its classification.",
  ),
};

const reasonField = (message: string): Named => onField('reason', message);

/** The causes every transition shares, the reason's among them. */
const TRANSITION_COMMON: Failures = {
  reason_too_long: reasonField(REASON_TOO_LONG),
  gl_account_reason_required: reasonField('Give a reason.'),
  draft_cancel_reason_required: reasonField('Give a reason for cancelling this draft.'),
  draft_cancel_reason_too_long: reasonField(REASON_TOO_LONG),
  gl_account_transition_not_allowed: { formError: NOT_IN_STATE },
  gl_account_concurrent_change: { formError: CONCURRENT },
  system_actor_refused: { formError: "A system account can't make this change." },
};

const UNCLASSIFIED: Named = {
  formError:
    'Your regulatory pack requires reporting lines that this account lacks. Its author sets them on the account record, under Reporting lines.',
};

type Transition = Exclude<AccountAction, 'edit'>;

/**
 * A Server Action argument comes from the client, so the verb that reaches the URL is re-derived
 * from fixed literals rather than checked and passed on: only these five can ever be sent.
 */
function transitionVerb(action: string): Transition | null {
  switch (action) {
    case 'submit':
      return 'submit';
    case 'approve':
      return 'approve';
    case 'reject':
      return 'reject';
    case 'deactivate':
      return 'deactivate';
    case 'cancel':
      return 'cancel';
    default:
      return null;
  }
}

/** Self-approval is refused under two names: approve's and deactivate's own sentences. */
const TRANSITION_FAILURES: Record<Transition, Failures> = {
  submit: {
    ...TRANSITION_COMMON,
    gl_account_not_the_maker: { formError: "Only the account's author can submit it." },
    gl_account_unclassified: UNCLASSIFIED,
  },
  approve: {
    ...TRANSITION_COMMON,
    gl_account_self_approval: { formError: "You can't approve an account you submitted." },
    gl_account_unclassified: UNCLASSIFIED,
  },
  reject: { ...TRANSITION_COMMON },
  deactivate: {
    ...TRANSITION_COMMON,
    gl_account_self_approval: { formError: "You can't deactivate an account you approved." },
    gl_account_has_children: {
      formError: 'This account has child accounts. Move or deactivate them first.',
    },
    gl_account_has_open_drafts: {
      formError: 'A draft or pending manual journal still uses this account.',
    },
    gl_account_has_open_position: { formError: 'This account still holds a balance.' },
    gl_account_referenced_by_active_rule: {
      formError: 'An active posting rule uses this account.',
    },
    fx_revaluation_account_in_use: {
      formError: 'This is the FX revaluation account. Choose another first.',
    },
    fx_rounding_account_in_use: {
      formError: 'This is the FX rounding account. Choose another first.',
    },
    fx_realised_account_in_use: {
      formError: "This is the realised FX account, so it can't be deactivated.",
    },
    retained_earnings_account_in_use: {
      formError: "This is the retained earnings account, so it can't be deactivated.",
    },
    statutory_reserve_account_in_use: {
      formError: "This is the statutory reserve account, so it can't be deactivated.",
    },
    inter_branch_account_in_use: {
      formError: "This is the inter-branch account, so it can't be deactivated.",
    },
    receipts_clearing_account_in_use: {
      formError: "This is the receipts clearing account, so it can't be deactivated.",
    },
    payouts_clearing_account_in_use: {
      formError: "This is the payouts clearing account, so it can't be deactivated.",
    },
    cash_over_short_account_in_use: {
      formError: "This is the cash over and short account, so it can't be deactivated.",
    },
    gl_account_referenced_by_mapping_set: {
      formError: 'An approved account mapping set uses this account.',
    },
  },
  cancel: {
    ...TRANSITION_COMMON,
    forbidden: { formError: "You don't have permission to cancel this draft." },
  },
};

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

const createInput = accountFormSchema.extend({ idempotencyKey });

/** A form's blank value as the wire's null (none); any other value as it is. */
function blankAsNull(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

function createBody(input: z.output<typeof createInput>): Record<string, unknown> {
  return {
    code: input.code,
    name: input.name,
    account_class: input.accountClass,
    usage: input.usage,
    parent_account_id: blankAsNull(input.parentAccountId),
    description: blankAsNull(input.description),
    is_contra_account: input.isContraAccount ?? false,
    manual_posting_allowed: input.manualPostingAllowed ?? false,
    is_control_account: input.isControlAccount ?? false,
    control_subledger_kind: blankAsNull(input.controlSubledgerKind),
    // Absent: the organisation's functional currency.
    ...(input.currencyCode ? { currency_code: input.currencyCode } : {}),
    designation: blankAsNull(input.designation),
    balance_watch: blankAsNull(input.balanceWatch),
    // Absent: the platform's default by class.
    ...(input.isMonetary === undefined ? {} : { is_monetary: input.isMonetary }),
  };
}

/** POST /gl-accounts (`gl_account.create`): the account is read back, then the record opens. */
export async function createAccountAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createInput, formData, async (input) => {
      const created = glAccountSchema.parse(
        await apiPost(ACCOUNTS, createBody(input), input.idempotencyKey),
      );
      // Rethrown by runServerAction (unstable_rethrow): the client opens the new record.
      redirect(`${RECORDS}/${created.id}`);
    });
    return namedFailure(result, CREATE_FAILURES);
  });
}

const editInput = accountEditSchema.extend({ idempotencyKey, accountId: uuidSchema });

/** The PATCH body: only the fields the form sent. A blank parent, description, control kind,
 * designation or balance watch is an explicit null (it clears); a blank currency never reaches here (refused). */
function editBody(input: z.output<typeof editInput>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const set = (key: string, value: unknown) => {
    if (value !== undefined) body[key] = value;
  };
  set('code', input.code);
  set('name', input.name);
  set('usage', input.usage);
  set('manual_posting_allowed', input.manualPostingAllowed);
  set('is_control_account', input.isControlAccount);
  set('currency_code', input.currencyCode);
  set('is_monetary', input.isMonetary);
  if (input.parentAccountId !== undefined)
    body.parent_account_id = blankAsNull(input.parentAccountId);
  if (input.description !== undefined) body.description = blankAsNull(input.description);
  if (input.controlSubledgerKind !== undefined) {
    body.control_subledger_kind = blankAsNull(input.controlSubledgerKind);
  }
  if (input.designation !== undefined) body.designation = blankAsNull(input.designation);
  if (input.balanceWatch !== undefined) body.balance_watch = blankAsNull(input.balanceWatch);
  return body;
}

/** PATCH /gl-accounts/{id} (`gl_account.update`). The contract takes no row version in the body:
 * the platform refuses a stale change itself (`gl_account_stale`). */
export async function updateAccountAction(
  accountId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('accountId', accountId);
  return settle(async () => {
    const result = await runServerAction(editInput, formData, async (input) => {
      const body = editBody(input);
      // A save that changed nothing sends nothing: the platform refuses an empty PATCH.
      if (Object.keys(body).length > 0) {
        await apiPatch(`${ACCOUNTS}/${input.accountId}`, body, input.idempotencyKey);
      }
      // Before the redirect, as updateBranch does: the record shows the new values.
      refresh();
      redirect(`${RECORDS}/${input.accountId}`);
    });
    return namedFailure(result, EDIT_FAILURES);
  });
}

/**
 * Submit, approve, reject, deactivate or cancel (`POST /gl-accounts/{id}/{action}`). The body
 * carries only the reason, or nothing when there is none; the key is the dialog's own.
 */
export async function transitionAccountAction(
  accountId: string,
  action: Transition,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('accountId', accountId);
  const verb = transitionVerb(action);
  if (verb === null) {
    return { ok: false, formError: UNEXPECTED, fieldErrors: {}, code: null, requestId: null };
  }
  return settle(async () => {
    const input = z.object({
      idempotencyKey,
      accountId: uuidSchema,
      reason: REASON_REQUIRED.includes(verb) ? reasonRequired : reasonOptional,
    });
    const result = await runServerAction(input, formData, (value) =>
      apiPost(
        `${ACCOUNTS}/${value.accountId}/${verb}`,
        value.reason ? { reason: value.reason } : {},
        value.idempotencyKey,
      ),
    );
    return namedFailure(result, TRANSITION_FAILURES[verb]);
  });
}
