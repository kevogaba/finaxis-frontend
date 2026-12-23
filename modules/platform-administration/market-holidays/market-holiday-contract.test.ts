import { describe, expect, it } from 'vitest';
import { marketHolidayPageSchema, marketHolidaySchema } from './market-holiday-contract';

const HOLIDAY_ID = '1a800000-0000-4000-8000-000000000001';

describe('marketHolidaySchema', () => {
  it('reads the platform wire shape into camelCase, keeping the date as dd-MM-yyyy', () => {
    const holiday = marketHolidaySchema.parse({
      id: HOLIDAY_ID,
      market_code: 'KE',
      holiday_date: '01-05-2027',
      name: 'Labour Day',
      source_citation: 'Gazette Notice 1234 of 2026',
      status: 'ACTIVE',
      created_at: '2026-07-01T08:00:00Z',
      updated_at: '2026-07-01T08:00:00Z',
    });

    expect(holiday).toEqual({
      id: HOLIDAY_ID,
      marketCode: 'KE',
      holidayDate: '01-05-2027',
      name: 'Labour Day',
      sourceCitation: 'Gazette Notice 1234 of 2026',
      status: 'ACTIVE',
    });
  });

  it('refuses a status outside ACTIVE and CANCELLED', () => {
    expect(() =>
      marketHolidaySchema.parse({
        id: HOLIDAY_ID,
        market_code: 'KE',
        holiday_date: '01-05-2027',
        name: 'Labour Day',
        source_citation: 'Notice',
        status: 'DRAFT',
        created_at: '2026-07-01T08:00:00Z',
        updated_at: '2026-07-01T08:00:00Z',
      }),
    ).toThrow();
  });

  it('refuses a date that is not dd-MM-yyyy', () => {
    expect(() =>
      marketHolidaySchema.parse({
        id: HOLIDAY_ID,
        market_code: 'KE',
        holiday_date: '2027-05-01',
        name: 'Labour Day',
        source_citation: 'Notice',
        status: 'ACTIVE',
        created_at: '2026-07-01T08:00:00Z',
        updated_at: '2026-07-01T08:00:00Z',
      }),
    ).toThrow();
  });
});

describe('marketHolidayPageSchema', () => {
  it('reads a page of holidays with its metadata', () => {
    const page = marketHolidayPageSchema.parse({
      items: [],
      page: {
        number: 0,
        size: 10,
        total_items: 0,
        total_pages: 0,
        has_next: false,
        has_previous: false,
      },
    });

    expect(page.items).toEqual([]);
    expect(page.page.totalItems).toBe(0);
  });
});
