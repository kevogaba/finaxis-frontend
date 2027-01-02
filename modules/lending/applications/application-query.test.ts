import { describe, expect, it } from 'vitest';
import { applicationsApiPath, parseApplicationQuery, parseToPayQuery } from './application-query';

const BRANCH = '8c000000-0000-4000-8000-000000000001';
const parse = (query: string) => parseApplicationQuery(new URLSearchParams(query));

describe('the applications list in the address', () => {
  it('shows every application until it is narrowed', () => {
    expect(parse('')).toEqual({ page: 0, size: 20 });
    expect(parse(`status=OFFERED&stage=BOARD&branch_id=${BRANCH}&overdue=true&page=2`)).toEqual({
      ...{ status: 'OFFERED', stage: 'BOARD', branchId: BRANCH, overdue: true, page: 2, size: 20 },
    });
  });

  it('drops what the platform would refuse', () => {
    expect(parse('status=LATE&stage=CHAIR&branch_id=main&overdue=1&size=7')).toEqual({
      page: 0,
      size: 20,
    });
  });

  it('pays out first, and only what was decided', () => {
    const toPay = (query: string) => parseToPayQuery(new URLSearchParams(query)).status;
    expect([toPay(''), toPay('status=OFFERED'), toPay('status=DRAFT')]).toEqual([
      ...['ACCEPTED', 'OFFERED', 'ACCEPTED'],
    ]);
  });

  it('asks the platform in its own words', () => {
    expect(applicationsApiPath({ stage: 'APPRAISAL', waitingForMe: true, page: 0, size: 20 })).toBe(
      '/api/v1/loan-applications?open_stage=APPRAISAL&waiting_for_me=true&page=0&size=20',
    );
  });
});
