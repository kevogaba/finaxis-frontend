import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import {
  businessDateHistoryPageSchema,
  cobReadinessSchema,
  currentBusinessDateSchema,
} from './business-date-contract';

/** One read per request, shared by the page and the app-bar indicator. */
export const getBusinessDate = cache(() =>
  apiGet('/api/v1/tenant/business-date', currentBusinessDateSchema),
);

export function listBusinessDateHistory(paging: { page: number; size: number }) {
  return apiGet(
    `/api/v1/tenant/business-date/history${toQueryString(paging)}`,
    businessDateHistoryPageSchema,
  );
}

/** One read per request, shared by the readiness card and the overview's readiness item. Needs
 * `cob.start` (and the `business_date.view` it implies), so call it only for a holder. */
export const getCobReadiness = cache(() =>
  apiGet('/api/v1/tenant/business-date/cob/readiness', cobReadinessSchema),
);
