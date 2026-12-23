import 'server-only';
import { cache } from 'react';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { tolerancePageSchema, toleranceSchema } from './tolerance-contract';
import {
  EXCHANGE_RATE_TOLERANCES,
  tolerancesApiPath,
  type TolerancesQuery,
} from './tolerance-query';
import type { ApprovedTolerances } from './tolerance-rules';

/** One page of tolerances, newest proposal first (`exchange_rate.view`). */
export function listTolerances(query: TolerancesQuery) {
  return apiGet(tolerancesApiPath(query), tolerancePageSchema);
}

/** One tolerance. `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getTolerance = cache(async (toleranceId: string) =>
  apiGet(`${EXCHANGE_RATE_TOLERANCES}/${uuidSchema.parse(toleranceId)}`, toleranceSchema),
);

/**
 * The tolerances in force: at most one per currency and one default, so one page of 100 (the
 * platform has no currency filter). More than that reads as unknown.
 */
export async function readApprovedTolerances(): Promise<ApprovedTolerances> {
  const read = await load(listTolerances({ status: 'APPROVED', page: 0, size: 100 }));
  if (!read.ok) return { known: false };
  const { items, page } = read.value;
  return page.totalItems > items.length ? { known: false } : { known: true, tolerances: items };
}
