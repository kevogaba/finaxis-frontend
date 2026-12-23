import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';

export type VersionAction = 'edit' | 'submit' | 'approve' | 'reject' | 'cancel' | 'retire';
export type VersionDialogAction = Exclude<VersionAction, 'edit' | 'submit'>;

/** The status each action needs. */
const STATUS: Record<VersionAction, string> = {
  edit: 'DRAFT',
  submit: 'DRAFT',
  cancel: 'DRAFT',
  approve: 'PENDING_APPROVAL',
  reject: 'PENDING_APPROVAL',
  retire: 'ACTIVE',
};

/** The code each action needs; cancel takes either (the platform then asks who wrote the draft). */
const CODES: Record<VersionAction, readonly string[]> = {
  edit: ['posting_rule.update'],
  submit: ['posting_rule.submit'],
  cancel: ['posting_rule.update', 'posting_rule.approve'],
  approve: ['posting_rule.approve'],
  reject: ['posting_rule.approve'],
  retire: ['posting_rule.approve'],
};

const ACTIONS: readonly VersionAction[] = [
  'edit',
  'submit',
  'approve',
  'reject',
  'cancel',
  'retire',
];

/** Every posting-rule route checks its code and the paired view tenant-wide. */
const holds = (holder: PermissionHolder, code: string) =>
  canAllTenantWide(holder, withViews([code]));

export const canReadPostingRules = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'posting_rule.view');

export const canCreatePostingRule = (holder: PermissionHolder): boolean =>
  holds(holder, 'posting_rule.create');

/** Creating a version and editing a draft take the same code. */
export const canWriteVersions = (holder: PermissionHolder): boolean =>
  holds(holder, 'posting_rule.update');

/**
 * What this person may try on a version in this status. The platform never says who wrote or
 * approved a version (AG-55), so an action its author or approver may not take still shows, and the
 * refusal names the reason.
 */
export function versionActions(holder: PermissionHolder, status: string): VersionAction[] {
  return ACTIONS.filter(
    (action) => STATUS[action] === status && CODES[action].some((code) => holds(holder, code)),
  );
}

/** One version of a rule can be in preparation at a time. */
export const isInProgress = (status: string): boolean =>
  status === 'DRAFT' || status === 'PENDING_APPROVAL';

export const isPostingRuleNotFound = (code: string | null): boolean =>
  code === 'accounting.posting_rule_not_found' ||
  code === 'accounting.posting_rule_version_not_found' ||
  code === 'resource_not_found';
