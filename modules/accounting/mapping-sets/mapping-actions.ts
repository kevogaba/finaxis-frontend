'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiGet, apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { mappingSetSchema } from './mapping-contract';
import { chosenAccountsSchema, mappingsBody, mappingSetFields } from './mapping-form-schema';

const SETS = '/api/v1/accounting/account-mapping-sets';
const RECORDS = '/accounting/mapping-sets';
const PREFIX = 'accounting.';

const CHECK_FIELDS = 'Check the highlighted fields and try again.';
const UNEXPECTED = 'Something went wrong. Try again in a moment.';
const REASON_REQUIRED = 'Give a reason of at least 3 characters.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';
const CHANGED = 'This set changed since you opened it. Refresh the page and check it again.';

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

const COMMON: Failures = {
  forbidden: { formError: "You don't have permission to do this." },
  mapping_set_not_found: { formError: 'This set no longer exists. Go back to the list.' },
  mapping_set_transition_not_allowed: {
    formError: "This set's status has changed, so this can't be done now. Refresh the page.",
  },
  mapping_set_stale: { formError: CHANGED },
  posting_retries_exhausted: {
    formError: 'Someone else was changing the same records. Try again in a moment.',
  },
};

const ACCOUNT_UNUSABLE =
  "An account can't be used for its role any more. It must be active, postable, of the right class and have no designation.";

/** Submit and approve check the accounts and the posting rules again. */
const CHECKED: Failures = {
  mapping_set_shape_conflict: {
    formError:
      'A posting rule could not post through these accounts, for example because two accounts it uses together have different currencies. Check the approved posting rules that use these roles.',
  },
  functional_currency_unavailable: {
    formError: 'The organisation has no functional currency yet. Set it, then try again.',
  },
};

const SAVE_FAILURES: Failures = {
  ...COMMON,
  mapping_set_duplicate: onField(
    'code',
    'Another set has this code. Only the code of a cancelled set can be used again.',
  ),
  mapping_set_invalid: { formError: 'Check the code, name and description, then try again.' },
  mapping_account_invalid: {
    formError: `${ACCOUNT_UNUSABLE} Reload the page and choose another.`,
  },
  mapping_set_not_the_maker: {
    formError: 'Only the person who created this draft can change it.',
  },
};

const REASON: Failures = {
  mapping_set_reason_required: onField('reason', REASON_REQUIRED),
  reason_too_long: onField('reason', REASON_TOO_LONG),
};

interface Transition {
  verb: string;
  reason: boolean;
  failures: Failures;
}

/** A Server Action argument comes from the client, so it only selects an entry here: the verb that
 * reaches the URL is the entry's own literal. */
const TRANSITIONS: Partial<Record<string, Transition>> = {
  submit: {
    verb: 'submit',
    reason: false,
    failures: {
      ...COMMON,
      ...CHECKED,
      mapping_account_invalid: { formError: `${ACCOUNT_UNUSABLE} Edit the set, then submit it.` },
      mapping_set_not_the_maker: {
        formError: 'Only the person who created this draft can submit it.',
      },
    },
  },
  approve: {
    verb: 'approve',
    reason: false,
    failures: {
      ...COMMON,
      ...CHECKED,
      mapping_account_invalid: {
        formError: `${ACCOUNT_UNUSABLE} Return the set so its author can change it.`,
      },
      mapping_set_self_approval: {
        formError: 'You prepared this set, so someone else must approve it.',
      },
    },
  },
  return: { verb: 'return', reason: true, failures: { ...COMMON, ...REASON } },
  cancel: {
    verb: 'cancel',
    reason: true,
    failures: {
      ...COMMON,
      ...REASON,
      forbidden: {
        formError: 'Only the person who created this draft, or an approver, can cancel it.',
      },
    },
  },
  retire: {
    verb: 'retire',
    reason: true,
    failures: {
      ...COMMON,
      ...REASON,
      mapping_set_retirer_is_approver: {
        formError: 'You approved this set, so someone else must retire it.',
      },
    },
  },
};

function namedFailure(result: ActionResult, failures: Failures): ActionResult {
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

const failed = (formError: string, code: string | null = null): ActionResult => ({
  ok: false,
  formError,
  fieldErrors: {},
  code,
  requestId: null,
});

/** A redirect keeps propagating; anything else becomes a safe failure (AGENTS.md's reducer rule). */
async function settle(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return failed(UNEXPECTED);
  }
}

const blankAsNull = (value: string) => (value === '' ? null : value);

const createInput = z.object({
  ...mappingSetFields,
  accounts: chosenAccountsSchema,
  idempotencyKey: z.uuid(),
});

/** POST /account-mapping-sets (`account_mapping.propose`), then the new record opens. */
export async function createMappingSetAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createInput, formData, async (input) => {
      const created = mappingSetSchema.parse(
        await apiPost(
          SETS,
          {
            code: input.code,
            name: input.name,
            description: blankAsNull(input.description),
            mappings: mappingsBody(input.accounts),
          },
          input.idempotencyKey,
        ),
      );
      redirect(`${RECORDS}/${created.id}`);
    });
    return namedFailure(result, SAVE_FAILURES);
  });
}

const amendInput = z.object({
  setId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  name: mappingSetFields.name,
  description: mappingSetFields.description,
  accounts: chosenAccountsSchema,
  idempotencyKey: z.uuid(),
});

/** PATCH /account-mapping-sets/{id}: the whole form is sent, so the accounts replace the old ones.
 * `row_version` is the one the form was opened with. */
export async function amendMappingSetAction(
  setId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('setId', setId);
  return settle(async () => {
    const result = await runServerAction(amendInput, formData, async (input) => {
      await apiPatch(
        `${SETS}/${input.setId}`,
        {
          row_version: input.rowVersion,
          name: input.name,
          description: blankAsNull(input.description),
          mappings: mappingsBody(input.accounts),
        },
        input.idempotencyKey,
      );
      refresh();
      redirect(`${RECORDS}/${input.setId}`);
    });
    return namedFailure(result, SAVE_FAILURES);
  });
}

const transitionInput = z.object({
  setId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  idempotencyKey: z.uuid(),
});
const reasonInput = transitionInput.extend({
  reason: z
    .string({ error: REASON_REQUIRED })
    .trim()
    .min(3, REASON_REQUIRED)
    .max(500, REASON_TOO_LONG),
});

/**
 * Submit, approve, return, cancel or retire. The platform takes no version on these (AG-54), so an
 * approver could approve accounts changed after the page loaded: approve reads the set again first
 * and stops when it is not the version shown.
 */
export async function transitionMappingSetAction(
  setId: string,
  action: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const transition = Object.hasOwn(TRANSITIONS, action) ? TRANSITIONS[action] : undefined;
  if (transition === undefined) return failed(UNEXPECTED);
  formData.set('setId', setId);
  return settle(async () => {
    const result = transition.reason
      ? await runServerAction(reasonInput, formData, async (input) => {
          await apiPost(
            `${SETS}/${input.setId}/${transition.verb}`,
            { reason: input.reason },
            input.idempotencyKey,
          );
        })
      : await runServerAction(transitionInput, formData, async (input) => {
          if (action === 'approve') {
            const current = await apiGet(`${SETS}/${input.setId}`, mappingSetSchema);
            // A retry whose first try landed finds the set approved: let the key replay it.
            if (current.status === 'PENDING_APPROVAL' && current.rowVersion !== input.rowVersion) {
              throw new BackendApiError(409, { code: 'accounting.mapping_set_stale' });
            }
          }
          await apiPost(`${SETS}/${input.setId}/${transition.verb}`, {}, input.idempotencyKey);
        });
    return namedFailure(result, transition.failures);
  });
}
