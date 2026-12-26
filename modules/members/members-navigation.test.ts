import { describe, expect, it } from 'vitest';
import {
  isNavigationItemCurrent,
  visibleNavigationItems,
} from '@/components/shell/navigation-items';
import { membersNavigationItems } from './members-navigation';

const ID = '1e000000-0000-4000-8000-000000000001';

describe('membersNavigationItems', () => {
  it('opens on the Register, then the search, for a holder of member.view at any branch', () => {
    const none = { permissions: [], tenantPermissions: [] };
    expect(visibleNavigationItems(membersNavigationItems, none)).toEqual([]);
    expect(
      visibleNavigationItems(membersNavigationItems, none, ['member.view']).map(
        ({ href, label }) => [href, label],
      ),
    ).toEqual([
      ['/members', 'Register'],
      ['/members/applications', 'Applications'],
      ['/members/changes', 'Changes'],
      ['/members/exits', 'Exits'],
      ['/members/kyc-reviews', 'KYC reviews'],
      ['/members/find', 'Find a member'],
    ]);
  });
});

describe('for a holder of employer.view alone', () => {
  it('holds Employers and nothing else', () => {
    const none = { permissions: [], tenantPermissions: [] };
    const items = visibleNavigationItems(membersNavigationItems, none, ['employer.view']);
    expect(items.map(({ href, label }) => [href, label])).toEqual([
      ['/members/employers', 'Employers'],
    ]);
  });
});

describe('for a data protection officer', () => {
  it('holds Data requests, and only where the view is tenant-wide', () => {
    const code = 'data_subject_request.view';
    const labels = (tenantPermissions: string[]) =>
      visibleNavigationItems(membersNavigationItems, {
        permissions: [code],
        tenantPermissions,
      }).map(({ label }) => label);
    expect(labels([code])).toEqual(['Data requests']);
    expect(labels([])).toEqual([]);
  });
});

describe('the Register on a member’s record', () => {
  const [register] = membersNavigationItems;

  it.each([
    ['/members', true],
    [`/members/${ID}`, true],
    [`/members/${ID}/identity`, true],
    // The workspace's own other pages are not the Register's.
    ['/members/find', false],
    ['/members/employers', false],
    [`/members/employers/${ID}`, false],
    ['/members/applications', false],
    ['/members/applications/new', false],
    ['/members/applications/new', false],
  ])('%s is the Register’s: %s', (pathname, current) => {
    expect(register && isNavigationItemCurrent(pathname, register)).toBe(current);
  });
});
