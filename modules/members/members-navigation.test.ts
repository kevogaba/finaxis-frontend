import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/workspace-navigation';
import { membersNavigationItems } from './members-navigation';

describe('membersNavigationItems', () => {
  it('opens on the Register, for a holder of member.view at any branch', () => {
    const none = { permissions: [], tenantPermissions: [] };
    expect(visibleNavigationItems(membersNavigationItems, none)).toEqual([]);
    expect(
      visibleNavigationItems(membersNavigationItems, none, ['member.view']).map(
        ({ href, label }) => [href, label],
      ),
    ).toEqual([['/members', 'Register']]);
  });
});
