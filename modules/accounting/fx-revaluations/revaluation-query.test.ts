import { describe, expect, it } from 'vitest';
import { parseRunsQuery } from './revaluation-query';

describe('parseRunsQuery', () => {
  it('keeps a real period and ignores a junk one, instead of failing the list', () => {
    const id = '22222222-2222-4222-8222-22222222222A';
    expect(parseRunsQuery(new URLSearchParams({ fiscal_period_id: id, page: '2' }))).toEqual({
      periodId: id.toLowerCase(),
      page: 2,
      size: 10,
    });
    expect(parseRunsQuery(new URLSearchParams('fiscal_period_id=x&size=7'))).toEqual({
      periodId: null,
      page: 0,
      size: 10,
    });
  });
});
