import { describe, expect, it } from 'vitest';
import { PERMISSION_VIEWS, requiredViews, withViews } from './permission-views';

describe('permission view pairs (ADR 0030, V22)', () => {
  it('names every view a mutation needs, in the platform order', () => {
    expect(requiredViews('user.invite')).toEqual(['membership.view', 'user.view']);
    expect(requiredViews('user.assign_role')).toEqual(['role_assignment.view']);
    expect(requiredViews('user.assign_self')).toEqual(['user.view']);
  });

  it('pairs the member verification and message template mutations with their views', () => {
    expect(requiredViews('member_identity.verify')).toEqual(['member.view']);
    expect(requiredViews('notification_template.manage')).toEqual(['notification_template.view']);
  });

  it('pairs the employer, consent and data-subject request mutations with their views', () => {
    expect(requiredViews('employer.manage')).toEqual(['employer.view']);
    expect(requiredViews('employer.approve')).toEqual(['employer.view']);
    expect(requiredViews('member_consent.record')).toEqual(['member.view']);
    expect(requiredViews('data_subject_request.manage')).toEqual(['data_subject_request.view']);
    expect(requiredViews('data_subject_request.approve')).toEqual(['data_subject_request.view']);
    // A view itself: a holder of it alone opens nothing.
    expect(requiredViews('member_document.view')).toEqual([]);
  });

  it('pairs the status, exit, import and switch-off mutations with their views', () => {
    for (const code of [
      'member_status.change',
      'member_status.approve',
      'member_exit.approve',
      'member.import',
      'member.import_approve',
    ]) {
      expect(requiredViews(code)).toEqual(['member.view']);
    }
    expect(requiredViews('maker_checker_switch.disable')).toEqual(['settings.view']);
  });

  it('needs nothing for a view or an unknown code', () => {
    expect(requiredViews('user.view')).toEqual([]);
    expect(requiredViews('auth.select_branch')).toEqual([]);
    expect(requiredViews('nope.create')).toEqual([]);
  });

  it("appends each code's views once, after the codes", () => {
    expect(withViews(['user.invite'])).toEqual(['user.invite', 'membership.view', 'user.view']);
    expect(withViews(['user.assign_role', 'role_assignment.view'])).toEqual([
      'user.assign_role',
      'role_assignment.view',
    ]);
    expect(withViews(['user.invite', 'user.approve'])).toEqual([
      'user.invite',
      'user.approve',
      'membership.view',
      'user.view',
    ]);
  });

  it('pairs only views', () => {
    const views = Object.values(PERMISSION_VIEWS).flat();
    expect(views.length).toBeGreaterThan(0);
    for (const view of views) expect(view).toMatch(/\.view$/);
  });
});
