import { describe, expect, it } from 'vitest';
import { parseChartQuery } from './chart-query';

describe('parseChartQuery', () => {
  it('reads control as true, false, or absent (all accounts)', () => {
    expect(parseChartQuery(new URLSearchParams('control=true')).control).toBe(true);
    expect(parseChartQuery(new URLSearchParams('control=false')).control).toBe(false);
    expect(parseChartQuery(new URLSearchParams('')).control).toBeNull();
  });

  it('treats any other control value as absent', () => {
    expect(parseChartQuery(new URLSearchParams('control=x')).control).toBeNull();
    expect(parseChartQuery(new URLSearchParams('control=1')).control).toBeNull();
  });

  it('trims the search, and reads a blank one as none', () => {
    const search = (q: string) => parseChartQuery(new URLSearchParams({ q })).search;
    expect(search('  cash ')).toBe('cash');
    expect(search('   ')).toBeNull();
    expect(search('x'.repeat(120))).toHaveLength(100);
    expect(parseChartQuery(new URLSearchParams('')).search).toBeNull();
  });

  it('reads the cursor, with an empty cursor meaning the first page', () => {
    expect(parseChartQuery(new URLSearchParams('cursor=1000')).cursor).toBe('1000');
    expect(parseChartQuery(new URLSearchParams('cursor=')).cursor).toBeNull();
    expect(parseChartQuery(new URLSearchParams('')).cursor).toBeNull();
  });

  it('defaults the size to 20, the default in PAGE_SIZES, and accepts a listed size', () => {
    expect(parseChartQuery(new URLSearchParams('')).size).toBe(20);
    expect(parseChartQuery(new URLSearchParams('size=50')).size).toBe(50);
    expect(parseChartQuery(new URLSearchParams('size=25')).size).toBe(20);
  });

  it('reads a valid trail and flags a malformed one without throwing', () => {
    expect(parseChartQuery(new URLSearchParams('trail=["","1000"]'))).toMatchObject({
      trail: ['', '1000'],
      malformed: false,
    });
    expect(parseChartQuery(new URLSearchParams('trail=not-json'))).toMatchObject({
      trail: [],
      malformed: true,
    });
    expect(parseChartQuery(new URLSearchParams('trail=[1,2]'))).toMatchObject({
      trail: [],
      malformed: true,
    });
  });
});
