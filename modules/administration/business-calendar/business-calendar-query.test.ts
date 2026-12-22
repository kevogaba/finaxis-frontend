import { describe, expect, it } from 'vitest';
import {
  CALENDAR_TABS,
  calendarWindowProblem,
  closureListApiPath,
  holidayListApiPath,
  parseCalendarTab,
  parseClosureListQuery,
  parseHolidayListQuery,
} from './business-calendar-query';

const BRANCH_ID = '7a1d2c3a-1111-4222-8333-444455556666';

describe('business calendar URL state', () => {
  it('reads the tab, defaulting to closures for an unknown or absent value', () => {
    expect(CALENDAR_TABS).toEqual(['closures', 'holidays']);
    expect(parseCalendarTab(new URLSearchParams())).toBe('closures');
    expect(parseCalendarTab(new URLSearchParams('tab=holidays'))).toBe('holidays');
    expect(parseCalendarTab(new URLSearchParams('tab=platform'))).toBe('closures');
  });

  it('drops a branch, status or date it cannot use, and keeps the valid ones', () => {
    const query = parseClosureListQuery(
      new URLSearchParams(
        `branch_id=${BRANCH_ID}&status=APPROVED&from=2098-12-01&to=not-a-date&page=2&size=20`,
      ),
    );
    expect(query).toEqual({
      branchId: BRANCH_ID,
      status: 'APPROVED',
      from: '2098-12-01',
      page: 2,
      size: 20,
    });
    const dropped = parseClosureListQuery(new URLSearchParams('branch_id=nope&status=DRAFT'));
    expect(dropped).toEqual({ page: 0, size: 10 });
  });

  it('builds the closure list path with dates as dd-MM-yyyy and no empty filters', () => {
    expect(
      closureListApiPath({
        branchId: BRANCH_ID,
        status: 'PENDING',
        from: '2098-12-01',
        page: 1,
        size: 10,
      }),
    ).toBe(
      `/api/v1/tenant/business-calendar/closures?branch_id=${BRANCH_ID}&status=PENDING&from=01-12-2098&page=1&size=10`,
    );
    expect(closureListApiPath({ page: 0, size: 10 })).toBe(
      '/api/v1/tenant/business-calendar/closures?page=0&size=10',
    );
  });

  it('reads and builds the holiday window the same way', () => {
    expect(parseHolidayListQuery(new URLSearchParams('to=2098-12-31'))).toEqual({
      to: '2098-12-31',
      page: 0,
      size: 10,
    });
    expect(holidayListApiPath({ to: '2098-12-31', page: 0, size: 10 })).toBe(
      '/api/v1/tenant/business-calendar/holidays?to=31-12-2098&page=0&size=10',
    );
  });

  it('flags a window whose end falls before its start, and no other', () => {
    expect(calendarWindowProblem('2098-12-02', '2098-12-01')).toBe('inverted');
    expect(calendarWindowProblem('2098-12-01', '2098-12-01')).toBeNull();
    expect(calendarWindowProblem(undefined, '2098-12-01')).toBeNull();
  });
});
