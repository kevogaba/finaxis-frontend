import { describe, expect, it } from 'vitest';
import { PAGE_SIZES } from '@/lib/api/paging';
import {
  DEFAULT_REGISTER_PAGE_SIZE,
  parseApplicationsQuery,
  parseRegisterQuery,
  registerApiPath,
} from './member-query';

const BRANCH = '20000000-0000-4000-8000-000000000001';
const parse = (query: string) => parseRegisterQuery(new URLSearchParams(query));

describe('parseRegisterQuery', () => {
  it('shows active members first, at a size the bar offers', () => {
    expect(parse('')).toEqual({ status: 'ACTIVE', page: 0, size: 20 });
    expect(PAGE_SIZES).toContain(DEFAULT_REGISTER_PAGE_SIZE);
  });

  it('keeps a register status, a branch and the page from the URL', () => {
    expect(parse(`status=DORMANT&branch_id=${BRANCH}&page=2&size=50`)).toEqual({
      status: 'DORMANT',
      branchId: BRANCH,
      page: 2,
      size: 50,
    });
  });

  it.each(['DRAFT', 'SUBMITTED', 'REJECTED', 'NOPE', 'active'])(
    'never lists %s: an application is not a member',
    (status) => {
      expect(parse(`status=${status}`).status).toBe('ACTIVE');
    },
  );

  it('drops a branch that is not an id', () => {
    expect(parse('branch_id=nope').branchId).toBeUndefined();
  });

  it('keeps a type it knows, and drops any other', () => {
    expect(parse('member_type=GROUP').memberType).toBe('GROUP');
    expect(parse('member_type=TRUST').memberType).toBeUndefined();
  });
});

describe('parseApplicationsQuery', () => {
  const drafts = (query: string, captures = true) =>
    parseApplicationsQuery(new URLSearchParams(query), 'DRAFT', captures);

  it('lists drafts whatever the address says, narrowed to the reader’s own on request', () => {
    expect(drafts('status=ACTIVE&member_type=JOINT&captured_by_me=true')).toMatchObject({
      status: 'DRAFT',
      memberType: 'JOINT',
      capturedByMe: true,
    });
    expect(drafts('captured_by_me=false').capturedByMe).toBe(false);
  });

  it('never narrows for a reader who starts none, and is shown no such filter', () => {
    expect(drafts('captured_by_me=true', false).capturedByMe).toBe(false);
  });
});

describe('registerApiPath', () => {
  it('always names a status', () => {
    expect(registerApiPath({ status: 'EXITED', page: 1, size: 20 })).toBe(
      '/api/v1/members?status=EXITED&page=1&size=20',
    );
    expect(registerApiPath({ status: 'ACTIVE', branchId: BRANCH, page: 0, size: 10 })).toBe(
      `/api/v1/members?branch_id=${BRANCH}&status=ACTIVE&page=0&size=10`,
    );
    expect(
      registerApiPath({
        status: 'DRAFT',
        memberType: 'JOINT',
        capturedByMe: true,
        page: 0,
        size: 20,
      }),
    ).toBe('/api/v1/members?status=DRAFT&member_type=JOINT&captured_by_me=true&page=0&size=20');
  });

  it("asks for the caller's own drafts by the platform's filter", () => {
    expect(registerApiPath({ status: 'DRAFT', capturedByMe: true, page: 0, size: 1 })).toBe(
      '/api/v1/members?status=DRAFT&captured_by_me=true&page=0&size=1',
    );
  });
});
