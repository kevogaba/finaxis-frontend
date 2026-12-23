'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { COMMON_FAILURES, namedFailure, type NamedFailures } from '../exchange-rates/named-failure';
import { createdRunSchema } from './revaluation-contract';
import { FX_REVALUATIONS } from './revaluation-query';
import { REVALUATIONS_PATH } from './revaluation-rules';

const RUN_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  fiscal_period_not_found: {
    formError: 'This period no longer exists. Go back to the fiscal calendar.',
  },
  fiscal_period_not_yet_open: { formError: "This period isn't open yet. Open it first." },
  fiscal_period_closed: { formError: 'This period is closed. Reopen it first.' },
  fiscal_period_locked: { formError: "This period is locked, so it can't be revalued." },
  fx_revaluation_period_not_ended: {
    formError:
      "This period hasn't ended yet. Run the revaluation once the business date reaches its last day.",
  },
  fx_revaluation_closing_rate_missing: {
    formError:
      'A closing rate for the last day of this period is missing. Nothing was posted. Refresh the page to see which currencies need one.',
  },
  fx_revaluation_account_missing: {
    formError:
      'No active account has the FX revaluation designation, so the gain or loss has nowhere to go. Nothing was posted. Set one up in the chart of accounts first.',
  },
  forbidden: { formError: "You don't have permission to run a revaluation." },
};

const runInput = z.object({ idempotencyKey: z.uuid(), periodId: uuidSchema });

/** Runs the period's revaluation, posts its journals, and opens the run's record. */
export async function runRevaluationAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(runInput, formData, async (input) => {
    const { run } = createdRunSchema.parse(
      await apiPost(FX_REVALUATIONS, { fiscal_period_id: input.periodId }, input.idempotencyKey),
    );
    // Rethrown by runServerAction (unstable_rethrow).
    redirect(`${REVALUATIONS_PATH}/${run.id}`);
  });
  return namedFailure(result, RUN_FAILURES);
}
