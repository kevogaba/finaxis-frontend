import { describe, expect, it } from 'vitest';

import { daysInclusive, fromWireDate, isoTodayIn, toWireDate } from './wire-date';

describe('toWireDate', () => {
  it('converts an ISO date to dd-MM-yyyy', () => {
    expect(toWireDate('2027-01-31')).toBe('31-01-2027');
  });

  it('accepts the leap day of a leap year', () => {
    expect(toWireDate('2028-02-29')).toBe('29-02-2028');
  });

  it('throws RangeError on an impossible date', () => {
    expect(() => toWireDate('2027-02-31')).toThrow(RangeError);
    expect(() => toWireDate('2027-02-29')).toThrow(RangeError);
  });

  it('throws RangeError on a malformed string', () => {
    expect(() => toWireDate('31-01-2027')).toThrow(RangeError);
    expect(() => toWireDate('2027-1-5')).toThrow(RangeError);
  });
});

describe('fromWireDate', () => {
  it('converts dd-MM-yyyy to an ISO date', () => {
    expect(fromWireDate('31-01-2027')).toBe('2027-01-31');
  });

  it('accepts the leap day of a leap year', () => {
    expect(fromWireDate('29-02-2028')).toBe('2028-02-29');
  });

  it('rejects the leap day of a non-leap year', () => {
    expect(() => fromWireDate('29-02-2027')).toThrow(RangeError);
  });

  it('throws RangeError on an impossible date', () => {
    expect(() => fromWireDate('31-02-2027')).toThrow(RangeError);
    expect(() => fromWireDate('00-01-2027')).toThrow(RangeError);
  });

  it('throws RangeError on a malformed string', () => {
    expect(() => fromWireDate('2027-01-31')).toThrow(RangeError);
  });
});

describe('wire date round trip', () => {
  it('round-trips ISO dates through the wire format', () => {
    for (const iso of ['2027-01-31', '2028-02-29', '1999-12-31', '2026-07-04']) {
      expect(fromWireDate(toWireDate(iso))).toBe(iso);
    }
  });
});

describe('daysInclusive', () => {
  it('counts both ends', () => {
    expect(daysInclusive('2026-01-01', '2026-01-01')).toBe(1);
    expect(daysInclusive('2026-01-01', '2026-12-31')).toBe(365);
    expect(daysInclusive('2024-01-01', '2024-12-31')).toBe(366);
    expect(daysInclusive('2025-09-07', '2026-09-07')).toBe(366);
    expect(daysInclusive('2025-09-06', '2026-09-07')).toBe(367);
  });

  it('does not map years 0-99 to 1900+', () => {
    expect(daysInclusive('0099-06-01', '0100-12-31')).toBe(579);
  });

  it('throws RangeError on a bad date', () => {
    expect(() => daysInclusive('2026-02-30', '2026-03-01')).toThrow(RangeError);
    expect(() => daysInclusive('2026-01-01', '01-03-2026')).toThrow(RangeError);
  });
});

describe('isoTodayIn', () => {
  it('uses the zone', () => {
    const now = new Date('2026-12-16T22:30:00Z');
    expect(isoTodayIn('Africa/Nairobi', now)).toBe('2026-12-17');
    expect(isoTodayIn('UTC', now)).toBe('2026-12-16');
  });
});
