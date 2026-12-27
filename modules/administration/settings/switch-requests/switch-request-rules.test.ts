import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  guardedSwitchLabel,
  isGuardedSwitch,
  mayAskSwitchOff,
  switchRequestActs,
} from './switch-request-rules';

const ME = '0a000000-0000-4000-8000-000000000001';
const OTHER = '0a000000-0000-4000-8000-000000000002';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const DISABLE = holding('settings.view', 'maker_checker_switch.disable');

describe('the second-person checks a request turns off', () => {
  it('are each decision’s own, and never an ordinary setting', () => {
    expect(isGuardedSwitch('require_maker_checker_for_member_status')).toBe(true);
    // One the platform adds later needs no change here.
    expect(isGuardedSwitch('require_maker_checker_for_dividends')).toBe(true);
    expect(isGuardedSwitch('require_maker_checker_for_user_invites')).toBe(true);
    expect(isGuardedSwitch('require_maker_checker_for_branch_creation')).toBe(true);
    expect(isGuardedSwitch('require_maker_checker_for_period_close')).toBe(true);
    // Platform ADR 0066: the one check that stays an ordinary setting.
    expect(isGuardedSwitch('require_maker_checker_for_share_reversals')).toBe(false);
    expect(isGuardedSwitch('member_number_prefix')).toBe(false);
  });

  it('are asked off by a holder across the institution', () => {
    expect(mayAskSwitchOff(DISABLE)).toBe(true);
    expect(mayAskSwitchOff(holding('settings.view', 'settings.update'))).toBe(false);
    expect(
      mayAskSwitchOff({ permissions: DISABLE.permissions, tenantPermissions: ['settings.view'] }),
    ).toBe(false);
  });

  it('are named by the platform, or by their key where the name can’t be read', () => {
    const key = 'require_maker_checker_for_member_status';
    expect(guardedSwitchLabel(key, [{ key, label: 'Require a second person' }])).toBe(
      'Require a second person',
    );
    expect(guardedSwitchLabel(key, [])).toBe('Second person for member status');
  });
});

describe('deciding on a request', () => {
  const request = { status: 'PENDING', requestedBy: OTHER };

  it('is for somebody other than who asked', () => {
    expect(switchRequestActs(request, ME, DISABLE)).toEqual(['approve', 'reject']);
    expect(switchRequestActs({ ...request, requestedBy: ME }, ME, DISABLE)).toEqual(['withdraw']);
  });

  it('is over once decided, and needs the permission', () => {
    for (const status of ['APPROVED', 'REJECTED', 'WITHDRAWN']) {
      expect(switchRequestActs({ ...request, status }, ME, DISABLE)).toEqual([]);
    }
    expect(switchRequestActs(request, ME, holding('settings.view'))).toEqual([]);
  });
});
