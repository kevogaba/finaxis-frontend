import { z } from 'zod';
import { pageSchema, businessDateSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The platform's market public holidays (`/api/v1/platform/market-holidays`, platform #507, ADR 0060
 * Q7). Snake_case on the wire, camelCase for the pages. The date stays `dd-MM-yyyy` (a business date,
 * with no zone); the page formats it.
 */

export const MARKET_HOLIDAY_STATUSES = ['ACTIVE', 'CANCELLED'] as const;

export type MarketHolidayStatus = (typeof MARKET_HOLIDAY_STATUSES)[number];

export const marketHolidaySchema = z
  .object({
    id: uuidSchema,
    market_code: z.string().regex(/^[A-Z]{2}$/),
    holiday_date: businessDateSchema,
    name: z.string(),
    source_citation: z.string(),
    status: z.enum(MARKET_HOLIDAY_STATUSES),
  })
  .transform((holiday) => ({
    id: holiday.id,
    marketCode: holiday.market_code,
    holidayDate: holiday.holiday_date,
    name: holiday.name,
    sourceCitation: holiday.source_citation,
    status: holiday.status,
  }));

export type MarketHoliday = z.output<typeof marketHolidaySchema>;

export const marketHolidayPageSchema = pageSchema(marketHolidaySchema);
