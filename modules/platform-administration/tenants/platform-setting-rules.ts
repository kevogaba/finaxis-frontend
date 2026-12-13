import { can, type PermissionHolder } from '@/auth/permissions';

/** The one platform-only setting today (TenantSettingCatalog, #278, ADR 0042). */
export const RETENTION_KEY = 'audit_retention_days';
/** The platform's floor (seven years) and ceiling (a century) for it. */
export const RETENTION_MIN_DAYS = 2555;
export const RETENTION_MAX_DAYS = 36500;

export const RETENTION_DESCRIPTION =
  'Routine records older than this are deleted, never sooner than 2555 days (7 years). Runs only where the platform has turned it on.';
export const RETENTION_OUT_OF_RANGE = `Enter ${RETENTION_MIN_DAYS} to ${RETENTION_MAX_DAYS} days.`;
export const SETTINGS_NEED_ACTIVE = 'Settings can be changed only for an active institution.';

/** The tab, its read and both writes: the route's own class-level gate, held in the platform
 * organisation (a CONTEXT code, so it implies no view). The effective set is enough here, not
 * `canTenantWide`: the platform organisation has no branches (V2 seeds none), so no branch-scope
 * grant of it can exist and a held code is always held tenant-wide. */
export function canManagePlatformSettings(holder: PermissionHolder): boolean {
  return can(holder, 'tenant_setting.manage_platform');
}
