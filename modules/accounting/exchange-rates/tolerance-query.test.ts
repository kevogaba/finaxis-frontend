import { describe, expect, it } from 'vitest';
import { parseTolerancesQuery, tolerancesApiPath } from './tolerance-query';

const parse = (query: string) => parseTolerancesQuery(new URLSearchParams(query));

describe('tolerances query', () => {
  it('reads the status and the page, and drops what the platform would refuse', () => {
    expect(parse('')).toEqual({ status: null, page: 0, size: 10 });
    expect(parse('status=RETIRED&page=2&size=20')).toEqual({
      status: 'RETIRED',
      page: 2,
      size: 20,
    });
    expect(parse('status=SUPERSEDED&page=-1')).toEqual({ status: null, page: 0, size: 10 });
  });

  it('builds the API path', () => {
    expect(tolerancesApiPath(parse('status=PENDING'))).toBe(
      '/api/v1/accounting/exchange-rate-tolerances?status=PENDING&page=0&size=10',
    );
  });
});
