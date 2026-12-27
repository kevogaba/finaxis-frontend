import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { SwitchRequest } from './switch-request-contract';

export const SWITCH_REQUESTS_PATH = '/admin/settings/requests';

const PREFIX = 'require_maker_checker_for_';
/** The one check the platform kept as an ordinary setting (its ADR 0066). */
const ORDINARY = `${PREFIX}share_reversals`;

/**
 * Whether a setting is one decision's own second-person check (ADR 0066): turned on at once, and
 * off only by a request somebody else approves. The platform doesn't mark them, but its rule for
 * their keys is fixed, so a check it adds later is one too.
 */
export const isGuardedSwitch = (key: string) => key.startsWith(PREFIX) && key !== ORDINARY;

/** Checked across the institution, whichever branch is selected. */
export const mayAskSwitchOff = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['maker_checker_switch.disable']));

/** The check's name, as Settings has it. */
export const guardedSwitchLabel = (
  key: string,
  settings: readonly { key: string; label: string | null }[],
) =>
  settings.find((setting) => setting.key === key)?.label ??
  `Second person for ${key.replace(PREFIX, '').replaceAll('_', ' ')}`;

export type SwitchRequestAct = 'approve' | 'reject' | 'withdraw';

/** What this person can do to a request now: who asked never decides. */
export function switchRequestActs(
  { status, requestedBy }: Pick<SwitchRequest, 'status' | 'requestedBy'>,
  userId: string | undefined,
  holder: PermissionHolder,
): SwitchRequestAct[] {
  if (status !== 'PENDING' || userId === undefined || !mayAskSwitchOff(holder)) return [];
  return requestedBy === userId ? ['withdraw'] : ['approve', 'reject'];
}
