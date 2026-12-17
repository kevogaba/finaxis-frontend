import { describe, expect, it } from 'vitest';
import { parseHistoryQuery, parsePeriodsQuery, parseYearsQuery } from './fiscal-query';

describe('fiscal calendar query', () => {
  it('defaults the years and periods size to 20 and the history size to 10', () => {
    expect(parseYearsQuery(new URLSearchParams(''))).toEqual({ page: 0, size: 20 });
    expect(parsePeriodsQuery(new URLSearchParams(''))).toEqual({
      page: 0,
      size: 20,
      status: null,
    });
    expect(parseHistoryQuery(new URLSearchParams(''))).toEqual({ page: 0, size: 10 });
  });

  it('accepts a listed size and falls back to the default for any other', () => {
    expect(parseYearsQuery(new URLSearchParams('size=50')).size).toBe(50);
    expect(parseYearsQuery(new URLSearchParams('size=25')).size).toBe(20);
    expect(parseHistoryQuery(new URLSearchParams('size=25')).size).toBe(10);
    expect(parseHistoryQuery(new URLSearchParams('size=30')).size).toBe(30);
  });

  it('keeps a valid period status and drops any other value to null', () => {
    expect(parsePeriodsQuery(new URLSearchParams('status=OPEN')).status).toBe('OPEN');
    expect(parsePeriodsQuery(new URLSearchParams('status=LOCKED')).status).toBe('LOCKED');
    expect(parsePeriodsQuery(new URLSearchParams('status=open')).status).toBeNull();
    expect(parsePeriodsQuery(new URLSearchParams('status=X')).status).toBeNull();
  });

  it('reads a negative or non-integer page as the first page', () => {
    expect(parseYearsQuery(new URLSearchParams('page=-2')).page).toBe(0);
    expect(parseYearsQuery(new URLSearchParams('page=1.5')).page).toBe(0);
    expect(parseHistoryQuery(new URLSearchParams('page=abc')).page).toBe(0);
    expect(parseHistoryQuery(new URLSearchParams('page=3')).page).toBe(3);
  });
});
