import { describe, expect, it } from 'vitest';
import { loansApiPath, parseLoanQuery, planOf } from './loan-query';

const BRANCH = '8c000000-0000-4000-8000-000000000001';
const parse = (query: string) => parseLoanQuery(new URLSearchParams(query));

describe('the loans list in the address', () => {
  it('shows every loan until it is narrowed', () => {
    expect(parse('')).toEqual({ page: 0, size: 20 });
    expect(parse(`number=%20L-000001%20&status=CLOSED&branch_id=${BRANCH}&page=2`)).toEqual({
      number: 'L-000001',
      status: 'CLOSED',
      branchId: BRANCH,
      page: 2,
      size: 20,
    });
  });

  it('drops what the platform would refuse', () => {
    expect(parse(`number=${'9'.repeat(101)}&status=LATE&product_id=normal&size=7`)).toEqual({
      page: 0,
      size: 20,
    });
  });

  it('asks the platform in its own words', () => {
    expect(loansApiPath({ number: 'OLD/2024/0117', page: 0, size: 20 })).toBe(
      '/api/v1/loans?loan_number=OLD%2F2024%2F0117&page=0&size=20',
    );
  });
});

describe('planOf', () => {
  it.each([
    ['plan=1', 1],
    ['', 3],
    // The plan in use, one that never was, and no number.
    ['plan=3', 3],
    ['plan=9', 3],
    ['plan=0', 3],
    ['plan=1;2', 3],
  ])('reads %s as plan %i of 3', (query, plan) => {
    expect(planOf(new URLSearchParams(query), 3)).toBe(plan);
  });
});
