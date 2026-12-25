import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { kindLabel, outcomeLabel, recordsDataRequests, requestActions } from './request-rules';

const VIEW = 'data_subject_request.view';
const MANAGE = 'data_subject_request.manage';
const APPROVE = 'data_subject_request.approve';
const wide = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const all = wide(VIEW, MANAGE, APPROVE);

const request = (over = {}) => ({
  kind: 'ACCESS',
  status: 'OPEN',
  recordedBy: 'someone',
  subject: null,
  ...over,
});
const erasure = (status: string, over = {}) =>
  request({
    kind: 'ERASURE',
    subject: { memberNumber: null, displayName: 'Omari Example', status },
    ...over,
  });

describe('requestActions', () => {
  it('completes or refuses an open request, and nothing once it is answered', () => {
    expect(requestActions(request(), 'me', all).actions).toEqual(['complete', 'refuse']);
    expect(requestActions(request({ status: 'REFUSED' }), 'me', all).actions).toEqual([]);
    expect(requestActions(request(), 'me', wide(VIEW, APPROVE)).actions).toEqual([]);
    // Checked tenant-wide, with its view.
    expect(requestActions(request(), 'me', wide(MANAGE)).actions).toEqual([]);
    expect(
      requestActions(request(), 'me', { permissions: [VIEW, MANAGE], tenantPermissions: [] })
        .actions,
    ).toEqual([]);
  });

  it('erases by a second person only', () => {
    expect(requestActions(erasure('EXITED'), 'me', all)).toEqual({
      actions: ['erase', 'refuse'],
      note: null,
    });
    const own = requestActions(erasure('EXITED', { recordedBy: 'me' }), 'me', all);
    expect(own.actions).toEqual(['refuse']);
    expect(own.note).toMatch(/You recorded this/);
    expect(requestActions(erasure('EXITED'), 'me', wide(VIEW, MANAGE))).toEqual({
      actions: ['refuse'],
      note: null,
    });
  });

  it.each([
    ['ACTIVE', /current member/],
    ['EXITING', /current member/],
    ['UNDER_REVIEW', /still being decided/],
  ])('says why somebody %s can’t be erased', (status, note) => {
    const { actions, note: why } = requestActions(erasure(status), 'me', all);
    expect(actions).toEqual(['refuse']);
    expect(why).toMatch(note);
  });
});

it('records a request from the member’s record only', () => {
  expect(recordsDataRequests(all)).toBe(false);
  expect(recordsDataRequests(wide(VIEW, MANAGE, 'member.view'))).toBe(true);
});

it('has words for what it doesn’t know', () => {
  expect(kindLabel('ACCESS')).toBe('Copy of their data');
  expect(kindLabel('PORTABILITY')).toBe('Portability');
  expect(outcomeLabel('ERASED')).toBe('Details erased');
});
