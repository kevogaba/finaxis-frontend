import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { marketHolidayPageSchema } from './market-holiday-contract';
import { marketHolidayListApiPath, type MarketHolidayListQuery } from './market-holiday-query';

/** One bounded page of the platform's market holidays, by date (`business_calendar.view`). */
export function listMarketHolidays(query: MarketHolidayListQuery) {
  return apiGet(marketHolidayListApiPath(query), marketHolidayPageSchema);
}
