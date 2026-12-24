'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  namedFailure,
  REASON_REQUIRED_FAILURE,
  REASON_TOO_LONG_FAILURE,
  rejectionReason,
  type NamedFailures,
} from '../exchange-rates/named-failure';
import { adoptionSchema } from './template-contract';
import { adoptionPath } from './template-rules';

const ADOPTIONS = '/api/v1/accounting/chart-template-adoptions';
const BUSY = {
  formError: "Someone else was changing the same records. Try again; it's safe to retry.",
};
const NOT_OFFERED = {
  formError: 'This template is no longer offered to your institution. Go back to the templates.',
};
const FAULTY = {
  formError:
    "This template doesn't match your pack's reporting lines. Nothing was created. Report it to the platform operator.",
};

/** What the platform checks at the request and again at the approval. */
const GATE: NamedFailures = {
  posting_retries_exhausted: BUSY,
  classification_pack_missing: {
    formError: 'Your institution has no regulatory pack in force, so no template can be used yet.',
  },
  chart_template_not_found: NOT_OFFERED,
  chart_template_not_in_pack: NOT_OFFERED,
  chart_template_not_active: NOT_OFFERED,
  chart_template_language_unavailable: {
    formError: 'This template is not available in that language.',
  },
  chart_template_too_large: {
    formError: 'This template has too many accounts to adopt. Report it to the platform operator.',
  },
  chart_not_empty: {
    formError:
      'The chart of accounts already has accounts, so a template can no longer be used. Only an empty chart can take one.',
  },
};

const requestInput = z.object({
  templateId: uuidSchema,
  languageCode: z.string().min(1).max(16),
  idempotencyKey: z.uuid(),
});

/** Requests the template in the language shown, then opens the request. */
export async function requestTemplateAction(
  templateId: string,
  languageCode: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('templateId', templateId);
  formData.set('languageCode', languageCode);
  const result = await runServerAction(requestInput, formData, async (input) => {
    const created = adoptionSchema.parse(
      await apiPost(
        ADOPTIONS,
        { chart_template_id: input.templateId, language_code: input.languageCode },
        input.idempotencyKey,
      ),
    );
    redirect(adoptionPath(created.id));
  });
  return namedFailure(result, {
    ...GATE,
    forbidden: { formError: "You don't have permission to request a chart template." },
    chart_template_adoption_exists: {
      formError: 'A template has already been requested or approved. Reload the page to see it.',
    },
  });
}

const DECISION: NamedFailures = {
  posting_retries_exhausted: BUSY,
  forbidden: { formError: "You don't have permission to do this." },
  chart_template_adoption_not_found: {
    formError: 'This request no longer exists. Go back to the templates.',
  },
  chart_template_adoption_not_pending: {
    formError: 'This request is no longer waiting for approval. Reload the page.',
  },
  chart_template_adoption_self_approval: {
    formError: 'You requested this chart, so someone else must decide.',
  },
  chart_template_adoption_not_the_maker: {
    formError: 'Only the person who requested this chart can withdraw it.',
  },
  chart_template_adoption_reason_required: REASON_REQUIRED_FAILURE,
  reason_too_long: REASON_TOO_LONG_FAILURE,
};

const decisionInput = z.object({ adoptionId: uuidSchema, idempotencyKey: z.uuid() });
const rejectInput = decisionInput.extend({ reason: rejectionReason });

/** The verb that reaches the URL is one of these literals, never the client's own string. */
function decisionVerb(action: string): 'approve' | 'withdraw' | null {
  switch (action) {
    case 'approve':
      return 'approve';
    case 'withdraw':
      return 'withdraw';
    default:
      return null;
  }
}

/** Approves, rejects or withdraws a request. An approval creates every account at once. */
export async function decideAdoptionAction(
  adoptionId: string,
  action: string,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  formData.set('adoptionId', adoptionId);
  if (action === 'reject') {
    const result = await runServerAction(rejectInput, formData, async (input) => {
      await apiPost(
        `${ADOPTIONS}/${input.adoptionId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      );
    });
    return namedFailure(result, DECISION);
  }
  const verb = decisionVerb(action);
  if (verb === null) {
    return {
      ok: false,
      formError: 'Something went wrong. Try again in a moment.',
      fieldErrors: {},
      code: null,
      requestId: null,
    };
  }
  const result = await runServerAction(decisionInput, formData, async (input) => {
    await apiPost(`${ADOPTIONS}/${input.adoptionId}/${verb}`, {}, input.idempotencyKey);
  });
  return namedFailure(
    result,
    verb === 'approve'
      ? {
          ...GATE,
          ...DECISION,
          chart_template_line_missing: FAULTY,
          gl_account_unclassified: FAULTY,
        }
      : DECISION,
  );
}
