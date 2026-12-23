import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  revaluationPreviewSchema,
  revaluationRunDetailSchema,
  revaluationRunPageSchema,
} from './revaluation-contract';
import { FX_REVALUATIONS, type RunsQuery } from './revaluation-query';

/** What a run would post for a period, as the ledger and rates stand now (`fx_revaluation.view`). */
export const getRevaluationPreview = cache(async (periodId: string) =>
  apiGet(
    `${FX_REVALUATIONS}/preview${toQueryString({ fiscal_period_id: uuidSchema.parse(periodId) })}`,
    revaluationPreviewSchema,
  ),
);

/** One page of runs, newest first. */
export function listRevaluationRuns(query: RunsQuery) {
  return apiGet(
    `${FX_REVALUATIONS}${toQueryString({
      fiscal_period_id: query.periodId ?? undefined,
      page: query.page,
      size: query.size,
    })}`,
    revaluationRunPageSchema,
  );
}

/** One run with a page of its lines. `async`, so a malformed id rejects instead of throwing. */
export async function getRevaluationRun(runId: string, paging: { page: number; size: number }) {
  return await apiGet(
    `${FX_REVALUATIONS}/${uuidSchema.parse(runId)}${toQueryString(paging)}`,
    revaluationRunDetailSchema,
  );
}
