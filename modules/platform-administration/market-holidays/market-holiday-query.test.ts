import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOLIDAY_PAGE_SIZE,
  holidayWindowProblem,
  marketHolidayListApiPath,
  parseMarketHolidayQuery,
} from './market-holiday-query';

const params = (query: string) => new URLSearchParams(query);

describe('parseMarketHolidayQuery', () => {
  it('defaults to the first page of ten with no filter', () => {
    expect(parseMarketHolidayQuery(params(''))).toEqual({
      page: 0,
      size: DEFAULT_HOLIDAY_PAGE_SIZE,
    });
    expect(DEFAULT_HOLIDAY_PAGE_SIZE).toBe(10);
  });

  it('keeps a two-letter market, a known status and real ISO dates from the URL', () => {
    expect(
      parseMarketHolidayQuery(
        params('market_code=KE&status=CANCELLED&from=2027-01-01&to=2027-12-31&page=2&size=20'),
      ),
    ).toEqual({
      market: 'KE',
      status: 'CANCELLED',
      from: '2027-01-01',
      to: '2027-12-31',
      page: 2,
      size: 20,
    });
  });

  it('drops a value the platform would refuse rather than sending it', () => {
    expect(
      parseMarketHolidayQuery(params('market_code=ke&status=DRAFT&from=2027-02-30&size=7')),
    ).toEqual({ page: 0, size: DEFAULT_HOLIDAY_PAGE_SIZE });
  });
});

describe('marketHolidayListApiPath', () => {
  it('sends the filters as the platform names them, with dates as dd-MM-yyyy', () => {
    expect(
      marketHolidayListApiPath({
        market: 'KE',
        status: 'ACTIVE',
        from: '2027-01-01',
        to: '2027-12-31',
        page: 1,
        size: 20,
      }),
    ).toBe(
      '/api/v1/platform/market-holidays?market_code=KE&status=ACTIVE&from=01-01-2027&to=31-12-2027&page=1&size=20',
    );
  });

  it('sends only the paging when no filter is set', () => {
    expect(marketHolidayListApiPath({ page: 0, size: 10 })).toBe(
      '/api/v1/platform/market-holidays?page=0&size=10',
    );
  });
});

describe('holidayWindowProblem', () => {
  it('names a window that ends before it starts', () => {
    expect(holidayWindowProblem('2027-06-01', '2027-05-31')).toBe('inverted');
  });

  it('accepts a window that starts and ends on the same day, or is open', () => {
    expect(holidayWindowProblem('2027-06-01', '2027-06-01')).toBeNull();
    expect(holidayWindowProblem('2027-06-01', undefined)).toBeNull();
    expect(holidayWindowProblem(undefined, undefined)).toBeNull();
  });
});
