import 'server-only';
import { cache } from 'react';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { thresholdPageSchema, thresholdSchema } from './threshold-contract';
import {
  BALANCE_WATCH_THRESHOLDS,
  thresholdsApiPath,
  type ThresholdsQuery,
} from './threshold-query';
import type { ApprovedThresholds } from './threshold-rules';

/** One page of thresholds, newest proposal first (`gl_account.view`). */
export function listThresholds(query: ThresholdsQuery) {
  return apiGet(thresholdsApiPath(query), thresholdPageSchema);
}

/** One threshold. `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getThreshold = cache(async (thresholdId: string) =>
  apiGet(`${BALANCE_WATCH_THRESHOLDS}/${uuidSchema.parse(thresholdId)}`, thresholdSchema),
);

/** The thresholds in force: at most one for each kind, so one page of 10. Null when unreadable. */
export const readApprovedThresholds = cache(async (): Promise<ApprovedThresholds> => {
  const read = await load(listThresholds({ status: 'APPROVED', page: 0, size: 10 }));
  return read.ok ? read.value.items : null;
});
