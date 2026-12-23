import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  canManageMarketHolidays,
  holidayCanChange,
  holidayNameProblem,
  marketHolidayBody,
  marketHolidayFormSchema,
  marketHolidayRenameSchema,
  SOURCE_MAX,
  NAME_MAX,
} from './market-holiday-rules';

const HOLIDAY_ID = '1a800000-0000-4000-8000-000000000001';
const KEY = '7b1f0c5e-3d2a-4e8b-9f10-1a2b3c4d5e6f';

const valid = {
  marketCode: 'KE',
  holidayDate: '2027-05-01',
  name: 'Labour Day',
  sourceCitation: 'Gazette Notice 1234 of 2026',
};

const holder = (tenantPermissions: string[]): PermissionHolder => ({
  permissions: tenantPermissions,
  tenantPermissions,
  branchPermissions: {},
});

describe('canManageMarketHolidays', () => {
  it('needs market_holiday.manage and its view, tenant-wide', () => {
    expect(
      canManageMarketHolidays(holder(['market_holiday.manage', 'business_calendar.view'])),
    ).toBe(true);
    expect(canManageMarketHolidays(holder(['business_calendar.view']))).toBe(false);
    expect(canManageMarketHolidays(holder(['market_holiday.manage']))).toBe(false);
  });
});

describe('holidayCanChange', () => {
  it('offers a rename and a cancel only on an ACTIVE holiday, to a holder of the manage code', () => {
    expect(holidayCanChange('ACTIVE', true)).toBe(true);
    expect(holidayCanChange('CANCELLED', true)).toBe(false);
    expect(holidayCanChange('ACTIVE', false)).toBe(false);
  });
});

describe('holidayNameProblem', () => {
  it('refuses a blank name and one over 200 code points, and counts a supplementary character once', () => {
    expect(holidayNameProblem('   ')).not.toBeNull();
    expect(holidayNameProblem('Labour Day')).toBeNull();
    expect(holidayNameProblem('😀'.repeat(NAME_MAX))).toBeNull();
    expect(holidayNameProblem('😀'.repeat(NAME_MAX + 1))).not.toBeNull();
  });
});

describe('marketHolidayFormSchema', () => {
  it('accepts a complete holiday with a country and a real date', () => {
    expect(marketHolidayFormSchema.safeParse(valid).success).toBe(true);
  });

  it('refuses a market outside the country list, a date that does not exist, and blank text', () => {
    const result = marketHolidayFormSchema.safeParse({
      marketCode: 'ZZ',
      holidayDate: '2027-02-30',
      name: '   ',
      sourceCitation: '',
    });

    expect(result.success).toBe(false);
    const fields = new Set(
      result.success ? [] : result.error.issues.map((issue) => String(issue.path[0])),
    );
    expect(fields).toEqual(new Set(['marketCode', 'holidayDate', 'name', 'sourceCitation']));
  });

  it('caps the source citation at 500 code points', () => {
    expect(
      marketHolidayFormSchema.safeParse({ ...valid, sourceCitation: 'x'.repeat(SOURCE_MAX) })
        .success,
    ).toBe(true);
    expect(
      marketHolidayFormSchema.safeParse({ ...valid, sourceCitation: 'x'.repeat(SOURCE_MAX + 1) })
        .success,
    ).toBe(false);
  });
});

describe('marketHolidayBody', () => {
  it('sends the wire names, the date as dd-MM-yyyy and the text trimmed', () => {
    expect(
      marketHolidayBody({ ...valid, name: '  Labour Day ', sourceCitation: ' Notice ' }),
    ).toEqual({
      market_code: 'KE',
      holiday_date: '01-05-2027',
      name: 'Labour Day',
      source_citation: 'Notice',
    });
  });
});

describe('marketHolidayRenameSchema', () => {
  it('needs the minted key, the holiday id and a name', () => {
    expect(
      marketHolidayRenameSchema.safeParse({
        idempotencyKey: KEY,
        holidayId: HOLIDAY_ID,
        name: 'Labour Day (renamed)',
      }).success,
    ).toBe(true);
    expect(
      marketHolidayRenameSchema.safeParse({ idempotencyKey: KEY, holidayId: 'nope', name: 'x' })
        .success,
    ).toBe(false);
  });
});

describe('the market list', () => {
  it('refuses the regions the platform’s ISO 3166-1 list does not name, and keeps a country', () => {
    for (const code of ['AC', 'CP', 'CQ', 'DG', 'EA', 'IC', 'TA', 'XK', 'ZZ']) {
      const result = marketHolidayFormSchema.safeParse({ ...valid, marketCode: code });
      expect(result.success, code).toBe(false);
    }
    expect(marketHolidayFormSchema.safeParse({ ...valid, marketCode: 'KE' }).success).toBe(true);
  });
});
