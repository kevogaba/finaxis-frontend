import { humanizeEnum } from '@/components/data-display/status-chip';

// parseAuditQuery drops any entityType outside this set.
export const AUDIT_ENTITY_TYPES = [
  { value: 'USER', label: 'User' },
  { value: 'USER_ACCOUNT', label: 'User account' },
  { value: 'MEMBERSHIP', label: 'Membership' },
  { value: 'USER_ROLE_ASSIGNMENT', label: 'Role assignment' },
  { value: 'USER_BRANCH_ASSIGNMENT', label: 'Branch assignment' },
  { value: 'ROLE', label: 'Role' },
  { value: 'BRANCH', label: 'Branch' },
  { value: 'ORGANISATION', label: 'Organisation' },
  { value: 'ORGANISATION_SETTING', label: 'Setting' },
  { value: 'BUSINESS_DATE', label: 'Business date' },
  { value: 'MEMBER', label: 'Member' },
  { value: 'EMPLOYER', label: 'Employer' },
  { value: 'BYLAW_POLICY_VERSION', label: 'By-laws' },
  { value: 'NOTIFICATION_TEMPLATE', label: 'Message template' },
  { value: 'API_ROUTE', label: 'Request' },
  { value: 'AUDIT_EVENT', label: 'Audit trail' },
] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number]['value'];

/**
 * Contract §G's explicit actions plus the common state-machine transitions, grouped by the
 * entity type each is recorded on. Unlisted actions still render through `actionLabel`'s fallback.
 */
export const AUDIT_ACTIONS = [
  { value: 'user.invite', label: 'Invited user', entityType: 'USER' },
  { value: 'user.approve', label: 'Approved user', entityType: 'USER' },
  { value: 'user.keycloak_provisioning', label: 'Provisioned identity', entityType: 'USER' },
  { value: 'user.application_invite', label: 'Sent application invite', entityType: 'USER' },
  { value: 'user.welcome_email', label: 'Sent welcome email', entityType: 'USER' },
  // A resend's failure only (platform #730).
  {
    value: 'user.keycloak_invitation_email',
    label: 'Identity invitation email',
    entityType: 'USER',
  },
  // BG-11 (platform #274): InvitationRecoveryService's rows.
  { value: 'user.invitation_retry', label: 'Retried identity provisioning', entityType: 'USER' },
  { value: 'user.invitation_resend', label: 'Resent invitation', entityType: 'USER' },
  // Rows written before the platform moved these to MEMBERSHIP sit on USER; both stay readable.
  { value: 'user_account.suspend', label: 'Suspended account', entityType: 'USER_ACCOUNT' },
  { value: 'user_account.reactivate', label: 'Reactivated account', entityType: 'USER_ACCOUNT' },
  {
    value: 'user_account.start_deactivation',
    label: 'Started account deactivation',
    entityType: 'USER_ACCOUNT',
  },
  {
    value: 'user_account.complete_deactivation',
    label: 'Completed account deactivation',
    entityType: 'USER_ACCOUNT',
  },
  { value: 'membership.suspend', label: 'Suspended membership', entityType: 'MEMBERSHIP' },
  { value: 'membership.reactivate', label: 'Reactivated membership', entityType: 'MEMBERSHIP' },
  {
    value: 'membership.revoke_pending',
    label: 'Revoked pending membership',
    entityType: 'MEMBERSHIP',
  },
  {
    value: 'membership.revoke_suspended',
    label: 'Revoked suspended membership',
    entityType: 'MEMBERSHIP',
  },
  {
    value: 'membership.assignments_revoked',
    label: 'Revoked assignments with membership',
    entityType: 'MEMBERSHIP',
  },
  {
    value: 'user.first_login_activation',
    label: 'Activated on first sign-in',
    entityType: 'USER_ACCOUNT',
  },
  { value: 'membership.revoke', label: 'Revoked membership', entityType: 'MEMBERSHIP' },
  { value: 'membership.activate', label: 'Activated membership', entityType: 'MEMBERSHIP' },
  // BG-28: the REINVITE transition's own row; a re-invitation writes no `user.invite`.
  { value: 'membership.reinvite', label: 'Re-invited member', entityType: 'MEMBERSHIP' },
  // BG-17 (platform #161): a type or primary-branch edit, naming the changed fields only.
  { value: 'membership.update', label: 'Edited membership', entityType: 'MEMBERSHIP' },
  { value: 'user.assign_role', label: 'Assigned role', entityType: 'USER_ROLE_ASSIGNMENT' },
  { value: 'user.revoke_role', label: 'Revoked role', entityType: 'USER_ROLE_ASSIGNMENT' },
  {
    value: 'user.deactivation_assignment_revoked',
    label: 'Revoked role on deactivation',
    entityType: 'USER_ROLE_ASSIGNMENT',
  },
  { value: 'role.create', label: 'Created role', entityType: 'ROLE' },
  { value: 'role.update', label: 'Updated role', entityType: 'ROLE' },
  { value: 'role.activate', label: 'Activated role', entityType: 'ROLE' },
  { value: 'role.deactivate', label: 'Deactivated role', entityType: 'ROLE' },
  { value: 'role.archive', label: 'Archived role', entityType: 'ROLE' },
  { value: 'role.assign_permission', label: 'Granted permission', entityType: 'ROLE' },
  { value: 'role.remove_permission', label: 'Removed permission', entityType: 'ROLE' },
  { value: 'branch.create_draft', label: 'Drafted branch', entityType: 'BRANCH' },
  { value: 'branch.update', label: 'Edited branch', entityType: 'BRANCH' },
  { value: 'branch.submit', label: 'Submitted branch', entityType: 'BRANCH' },
  { value: 'branch.activate', label: 'Activated branch', entityType: 'BRANCH' },
  {
    value: 'branch.return_for_changes',
    label: 'Returned branch for changes',
    entityType: 'BRANCH',
  },
  { value: 'branch.withdraw', label: 'Withdrew branch', entityType: 'BRANCH' },
  { value: 'branch.discard', label: 'Discarded branch draft', entityType: 'BRANCH' },
  { value: 'branch.suspend', label: 'Suspended branch', entityType: 'BRANCH' },
  { value: 'branch.reactivate', label: 'Reactivated branch', entityType: 'BRANCH' },
  { value: 'branch.self_approve', label: 'Approved own branch change', entityType: 'BRANCH' },
  { value: 'branch.close', label: 'Closed branch', entityType: 'BRANCH' },
  { value: 'branch.assign_user', label: 'Assigned user to branch', entityType: 'BRANCH' },
  { value: 'branch.revoke_user', label: 'Removed user from branch', entityType: 'BRANCH' },
  { value: 'organisation.create_draft', label: 'Drafted organisation', entityType: 'ORGANISATION' },
  {
    value: 'organisation.amend_draft',
    label: 'Amended organisation draft',
    entityType: 'ORGANISATION',
  },
  { value: 'organisation.submit', label: 'Submitted organisation', entityType: 'ORGANISATION' },
  { value: 'organisation.activate', label: 'Activated organisation', entityType: 'ORGANISATION' },
  { value: 'organisation.suspend', label: 'Suspended organisation', entityType: 'ORGANISATION' },
  {
    value: 'organisation.reactivate',
    label: 'Reactivated organisation',
    entityType: 'ORGANISATION',
  },
  {
    value: 'organisation.deprovision_assignment_revoked',
    label: 'Revoked assignments on deprovisioning',
    entityType: 'ORGANISATION',
  },
  { value: 'tenant.bootstrap_retry', label: 'Retried bootstrap', entityType: 'ORGANISATION' },
  { value: 'settings.update', label: 'Changed setting', entityType: 'ORGANISATION_SETTING' },
  { value: 'business_date.advance', label: 'Advanced business date', entityType: 'BUSINESS_DATE' },
  { value: 'cob.start', label: 'Started close of business', entityType: 'BUSINESS_DATE' },
  { value: 'cob.complete', label: 'Completed close of business', entityType: 'BUSINESS_DATE' },
  { value: 'business_date.reopen', label: 'Reopened business date', entityType: 'BUSINESS_DATE' },
  // ADR 0062: a member of the society, never a staff membership.
  { value: 'member.capture', label: 'Captured member', entityType: 'MEMBER' },
  { value: 'member.amend', label: 'Amended member', entityType: 'MEMBER' },
  { value: 'member.submit', label: 'Submitted application', entityType: 'MEMBER' },
  {
    value: 'member.complete_verification',
    label: 'Completed identity checks',
    entityType: 'MEMBER',
  },
  { value: 'member.return', label: 'Returned application', entityType: 'MEMBER' },
  { value: 'member.reject', label: 'Rejected application', entityType: 'MEMBER' },
  { value: 'member.approve', label: 'Approved application', entityType: 'MEMBER' },
  { value: 'member.admit', label: 'Admitted member', entityType: 'MEMBER' },
  { value: 'member.withdraw', label: 'Withdrew application', entityType: 'MEMBER' },
  { value: 'member.change_propose', label: 'Proposed member change', entityType: 'MEMBER' },
  { value: 'member.change_withdraw', label: 'Withdrew member change', entityType: 'MEMBER' },
  { value: 'member.change_reject', label: 'Rejected member change', entityType: 'MEMBER' },
  { value: 'member.change_approve', label: 'Approved member change', entityType: 'MEMBER' },
  {
    value: 'member.change_document_upload',
    label: 'Added document to member change',
    entityType: 'MEMBER',
  },
  {
    value: 'member.change_document_remove',
    label: 'Removed document from member change',
    entityType: 'MEMBER',
  },
  { value: 'member.kyc_review_submit', label: 'Submitted KYC review', entityType: 'MEMBER' },
  { value: 'member.kyc_review_withdraw', label: 'Withdrew KYC review', entityType: 'MEMBER' },
  { value: 'member.kyc_review_approve', label: 'Approved KYC review', entityType: 'MEMBER' },
  { value: 'member.kyc_review_return', label: 'Returned KYC review', entityType: 'MEMBER' },
  {
    value: 'member.identifiers_replace',
    label: 'Changed identity numbers and contacts',
    entityType: 'MEMBER',
  },
  { value: 'member.identifier_verify', label: 'Checked identity number', entityType: 'MEMBER' },
  {
    value: 'member.identifier_search',
    label: 'Searched members by identity number or contact',
    entityType: 'MEMBER',
  },
  {
    value: 'member.related_parties_replace',
    label: 'Changed next of kin and nominees',
    entityType: 'MEMBER',
  },
  { value: 'member.employments_replace', label: 'Changed employment', entityType: 'MEMBER' },
  { value: 'member.signatories_replace', label: 'Changed signatories', entityType: 'MEMBER' },
  { value: 'member.document_upload', label: 'Added document', entityType: 'MEMBER' },
  { value: 'member.document_update', label: 'Changed document details', entityType: 'MEMBER' },
  { value: 'member.document_remove', label: 'Removed document', entityType: 'MEMBER' },
  { value: 'member.document_view', label: 'Opened document', entityType: 'MEMBER' },
  { value: 'member.consent_record', label: 'Recorded consent', entityType: 'MEMBER' },
  // The platform files a data-subject request and its answers under the member they are about.
  { value: 'data_subject_request.open', label: 'Recorded data request', entityType: 'MEMBER' },
  { value: 'data_subject_request.complete', label: 'Completed data request', entityType: 'MEMBER' },
  { value: 'data_subject_request.refuse', label: 'Refused data request', entityType: 'MEMBER' },
  { value: 'member.data_export', label: 'Exported personal data', entityType: 'MEMBER' },
  { value: 'member.erase', label: 'Erased personal data', entityType: 'MEMBER' },
  { value: 'employer.create', label: 'Registered employer', entityType: 'EMPLOYER' },
  { value: 'employer.change', label: 'Proposed employer change', entityType: 'EMPLOYER' },
  { value: 'employer.deactivate', label: 'Proposed employer deactivation', entityType: 'EMPLOYER' },
  { value: 'employer.reactivate', label: 'Proposed employer reactivation', entityType: 'EMPLOYER' },
  { value: 'employer.approve', label: 'Approved employer proposal', entityType: 'EMPLOYER' },
  { value: 'employer.reject', label: 'Rejected employer proposal', entityType: 'EMPLOYER' },
  { value: 'employer.withdraw', label: 'Withdrew employer proposal', entityType: 'EMPLOYER' },
  { value: 'bylaw.propose', label: 'Proposed by-laws', entityType: 'BYLAW_POLICY_VERSION' },
  { value: 'bylaw.approve', label: 'Approved by-laws', entityType: 'BYLAW_POLICY_VERSION' },
  { value: 'bylaw.reject', label: 'Rejected by-laws', entityType: 'BYLAW_POLICY_VERSION' },
  { value: 'bylaw.withdraw', label: 'Withdrew by-laws', entityType: 'BYLAW_POLICY_VERSION' },
  {
    value: 'notification_template.manage',
    label: 'Changed message template',
    entityType: 'NOTIFICATION_TEMPLATE',
  },
  {
    value: 'notification_default_template.manage',
    label: 'Changed default message template',
    entityType: 'NOTIFICATION_TEMPLATE',
  },
  { value: 'api.access_denied', label: 'Access denied', entityType: 'API_ROUTE' },
  { value: 'audit.export', label: 'Exported audit events', entityType: 'AUDIT_EVENT' },
  {
    value: 'audit.retention_purge',
    label: 'Purged expired audit events',
    entityType: 'AUDIT_EVENT',
  },
] as const;

const LABELS = new Map<string, string>(AUDIT_ACTIONS.map((action) => [action.value, action.label]));

export function actionLabel(action: string): string {
  const known = LABELS.get(action);
  if (known) return known;
  const [subject = action, verb = ''] = action.split('.');
  return verb ? `${humanizeEnum(subject)}: ${verb.replace(/_/g, ' ')}` : humanizeEnum(subject);
}

/**
 * Action options for the Action select, narrowed to `entityType`. `selected` is the parsed
 * `AuditQuery.action` (never the raw URL value; parseAuditQuery owns validation). It is appended
 * when the narrowed list lacks it (an unlisted §G transition, or an action recorded under another
 * entity type), so the Select names an applied filter instead of rendering blank.
 */
export function actionsForEntityType(
  entityType?: string,
  selected?: string,
): readonly { value: string; label: string }[] {
  const actions = entityType
    ? AUDIT_ACTIONS.filter((action) => action.entityType === entityType)
    : AUDIT_ACTIONS;
  return selected && !actions.some((action) => action.value === selected)
    ? [...actions, { value: selected, label: actionLabel(selected) }]
    : actions;
}

export function entityTypeLabel(entityType: string): string {
  return (
    AUDIT_ENTITY_TYPES.find((type) => type.value === entityType)?.label ?? humanizeEnum(entityType)
  );
}
