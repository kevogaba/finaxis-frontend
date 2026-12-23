'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiGet, apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { factsJsonSchema } from './facts-schema';
import { postingRuleSchema, ruleVersionSchema } from './posting-rule-contract';
import {
  ACCOUNTS,
  COMMON,
  namedFailure,
  onField,
  REASON,
  REASON_REQUIRED,
  REASON_TOO_LONG,
  SAMPLE,
  say,
  SHAPE,
  type Failures,
} from './posting-rule-failures';
import { ruleFields } from './rule-form-schema';
import { DATE_REQUIRED, versionBodySchema } from './version-form-schema';

const RULES = '/api/v1/accounting/posting-rules';
const VERSIONS = '/api/v1/accounting/posting-rule-versions';
const RECORDS = '/accounting/posting-rules';
const UNEXPECTED = 'Something went wrong. Try again in a moment.';

const failed = (formError: string): ActionResult => ({
  ok: false,
  formError,
  fieldErrors: {},
  code: null,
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

const NOT_THE_AUTHOR = say('Only the person who created this draft can change or submit it.');

const createRuleInput = z.object({ ...ruleFields, idempotencyKey: z.uuid() });

/** POST /posting-rules (`posting_rule.create`), then the new rule opens. */
export async function createPostingRuleAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return settle(async () => {
    const result = await runServerAction(createRuleInput, formData, async (input) => {
      const created = postingRuleSchema.parse(
        await apiPost(
          RULES,
          {
            code: input.code,
            name: input.name,
            description: blankAsNull(input.description),
            selector: {
              event_code: input.eventCode,
              product_class: blankAsNull(input.productClass),
              currency_code: blankAsNull(input.currencyCode),
            },
          },
          input.idempotencyKey,
        ),
      );
      redirect(`${RECORDS}/${created.id}`);
    });
    return namedFailure(result, {
      ...COMMON,
      posting_rule_duplicate: say(
        'Another rule already has this code, or answers the same event, product class and currency. Look for it in the list: a changed rule is a new version of it.',
      ),
    });
  });
}

const SAVE_FAILURES: Failures = {
  ...COMMON,
  ...ACCOUNTS,
  posting_rule_legs_invalid: say(
    'A version can have only one rounding leg, and only one leg on each side can take what is left of an amount. Check the legs.',
  ),
  posting_rule_version_in_progress: say(
    'This rule already has a version in preparation. Finish or cancel that one first.',
  ),
  posting_rule_version_not_editable: say(
    "This version is no longer a draft, so it can't be changed. Refresh the page.",
  ),
  posting_rule_not_the_maker: NOT_THE_AUTHOR,
};

const createVersionInput = z.object({
  ruleId: uuidSchema,
  ...versionBodySchema,
  idempotencyKey: z.uuid(),
});

/** POST /posting-rules/{id}/versions (`posting_rule.update`), then the new draft opens. */
export async function createRuleVersionAction(
  ruleId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('ruleId', ruleId);
  return settle(async () => {
    const result = await runServerAction(createVersionInput, formData, async (input) => {
      const created = ruleVersionSchema.parse(
        await apiPost(
          `${RULES}/${input.ruleId}/versions`,
          {
            effective_from: input.effectiveFrom,
            description: input.description,
            legs: input.legs,
          },
          input.idempotencyKey,
        ),
      );
      redirect(`${RECORDS}/${input.ruleId}/versions/${created.id}`);
    });
    return namedFailure(result, SAVE_FAILURES);
  });
}

const amendInput = z.object({
  versionId: uuidSchema,
  ruleId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  ...versionBodySchema,
  idempotencyKey: z.uuid(),
});

/** PATCH /posting-rule-versions/{id}: the whole form is sent, so the legs replace the old ones. */
export async function amendRuleVersionAction(
  version: { id: string; ruleId: string },
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('versionId', version.id);
  formData.set('ruleId', version.ruleId);
  return settle(async () => {
    const result = await runServerAction(amendInput, formData, async (input) => {
      await apiPatch(
        `${VERSIONS}/${input.versionId}`,
        {
          row_version: input.rowVersion,
          effective_from: input.effectiveFrom,
          description: input.description,
          legs: input.legs,
        },
        input.idempotencyKey,
      );
      refresh();
      redirect(`${RECORDS}/${input.ruleId}/versions/${input.versionId}`);
    });
    return namedFailure(result, SAVE_FAILURES);
  });
}

const submitInput = z.object({
  versionId: uuidSchema,
  ruleId: uuidSchema,
  facts: factsJsonSchema,
  mappingSetId: uuidSchema.or(z.literal('')).optional(),
  idempotencyKey: z.uuid(),
});

/** POST .../submit: the sample amounts must balance, as a posting would. They are not kept. */
export async function submitRuleVersionAction(
  version: { id: string; ruleId: string },
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('versionId', version.id);
  formData.set('ruleId', version.ruleId);
  return settle(async () => {
    const result = await runServerAction(submitInput, formData, async (input) => {
      await apiPost(
        `${VERSIONS}/${input.versionId}/submit`,
        {
          preview_facts: input.facts,
          ...(input.mappingSetId ? { mapping_set_id: input.mappingSetId } : {}),
        },
        input.idempotencyKey,
      );
      refresh();
      redirect(`${RECORDS}/${input.ruleId}/versions/${input.versionId}`);
    });
    return namedFailure(result, {
      ...COMMON,
      ...ACCOUNTS,
      ...SHAPE,
      ...SAMPLE,
      posting_rule_not_the_maker: NOT_THE_AUTHOR,
    });
  });
}

const reasonText = (required: boolean) => {
  const text = z.string({ error: REASON_REQUIRED }).trim().max(500, REASON_TOO_LONG);
  return required ? text.min(3, REASON_REQUIRED) : text;
};
const transitionInput = {
  versionId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
  idempotencyKey: z.uuid(),
};
const approveInput = z.object({ ...transitionInput, reason: reasonText(false) });
const reasonInput = z.object({ ...transitionInput, reason: reasonText(true) });
const retireInput = reasonInput.extend({
  effectiveTo: z.iso.date({ error: DATE_REQUIRED }).transform(toWireDate),
});

/**
 * Approve. The platform takes no version on it, so a checker could approve legs changed after the
 * page loaded: read the version again first and stop when it is not the one shown.
 */
export async function approveRuleVersionAction(
  versionId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('versionId', versionId);
  return settle(async () => {
    const result = await runServerAction(approveInput, formData, async (input) => {
      const current = await apiGet(`${VERSIONS}/${input.versionId}`, ruleVersionSchema);
      // A retry whose first try landed finds the version approved: let the key replay it.
      if (current.status === 'PENDING_APPROVAL' && current.rowVersion !== input.rowVersion) {
        throw new BackendApiError(409, { code: 'accounting.posting_rule_version_stale' });
      }
      await apiPost(
        `${VERSIONS}/${input.versionId}/approve`,
        input.reason === '' ? {} : { reason: input.reason },
        input.idempotencyKey,
      );
    });
    return namedFailure(result, {
      ...COMMON,
      ...ACCOUNTS,
      ...SHAPE,
      ...REASON,
      posting_rule_self_approval: say(
        'You wrote or submitted this version, so someone else must approve it.',
      ),
      posting_rule_window_invalid: say(
        "The start date can't be approved. It must be after the business date and after the current version's start, and it can't take over days another rule has already answered for. Return the version to draft so its author can choose a later date.",
      ),
      posting_rule_selector_overlap: say(
        'Another rule already answers the same event just as closely from this date, so a posting could not choose between them. Retire that version, or return this one to draft.',
      ),
      mapping_set_shape_conflict: say(
        'An approved mapping set gives these roles accounts that this version could not post through, for example in different currencies. Retire that mapping set, or return this version to draft.',
      ),
    });
  });
}

/** Reject returns a pending version to its author; cancel closes a draft for good. */
export async function rejectOrCancelRuleVersionAction(
  versionId: string,
  action: 'reject' | 'cancel',
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  // A Server Action argument comes from the client: only these two verbs may reach the URL.
  const verb = action === 'cancel' ? 'cancel' : 'reject';
  formData.set('versionId', versionId);
  return settle(async () => {
    const result = await runServerAction(reasonInput, formData, async (input) => {
      await apiPost(
        `${VERSIONS}/${input.versionId}/${verb}`,
        { reason: input.reason },
        input.idempotencyKey,
      );
    });
    return namedFailure(result, {
      ...COMMON,
      ...REASON,
      ...(verb === 'cancel' && {
        forbidden: say('Only the person who created this draft, or an approver, can cancel it.'),
      }),
    });
  });
}

/** Retire: the version answers for its last day, then nothing does until another starts. */
export async function retireRuleVersionAction(
  versionId: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('versionId', versionId);
  return settle(async () => {
    const result = await runServerAction(retireInput, formData, async (input) => {
      await apiPost(
        `${VERSIONS}/${input.versionId}/retire`,
        { reason: input.reason, effective_to: input.effectiveTo },
        input.idempotencyKey,
      );
    });
    return namedFailure(result, {
      ...COMMON,
      ...REASON,
      posting_rule_effective_to_required: onField('effectiveTo', DATE_REQUIRED),
      posting_rule_window_invalid: onField(
        'effectiveTo',
        "Choose a day on or after both the business date and the version's start.",
      ),
      posting_rule_self_approval: say('You approved this version, so someone else must retire it.'),
    });
  });
}
