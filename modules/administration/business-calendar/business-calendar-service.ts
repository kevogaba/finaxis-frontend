import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  businessCalendarClosurePageSchema,
  businessCalendarClosureSchema,
  marketHolidayPageSchema,
} from './business-calendar-contract';
import {
  closureListApiPath,
  holidayListApiPath,
  type ClosureListQuery,
  type HolidayListQuery,
} from './business-calendar-query';

/** One bounded page of the closures the caller may see, by date (target-aware, ADR 0030). */
export function listClosures(query: ClosureListQuery) {
  return apiGet(closureListApiPath(query), businessCalendarClosurePageSchema);
}

/** One bounded page of the tenant's market holidays that are ACTIVE, by date. */
export function listHolidays(query: HolidayListQuery) {
  return apiGet(holidayListApiPath(query), marketHolidayPageSchema);
}

/**
 * One closure of any status. `async`, so a malformed id rejects (a `load()` failure) instead of
 * throwing synchronously. Cached: the record page reads it once per request.
 */
export const getClosure = cache(async (closureId: string) => {
  const id = uuidSchema.parse(closureId);
  return await apiGet(
    `/api/v1/tenant/business-calendar/closures/${id}`,
    businessCalendarClosureSchema,
  );
});
