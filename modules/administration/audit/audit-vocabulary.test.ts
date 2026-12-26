import { describe, expect, it } from 'vitest';
import {
  actionLabel,
  actionsForEntityType,
  AUDIT_ACTIONS,
  entityTypeLabel,
} from './audit-vocabulary';

describe('audit vocabulary', () => {
  it('labels known actions and falls back readably for unknown ones', () => {
    expect(actionLabel('user.invite')).toBe('Invited user');
    expect(actionLabel('branch.create_draft')).toBe('Drafted branch');
    expect(actionLabel('gl_account.approve')).toBe('Gl account: approve');
  });

  it('narrows actions to an entity type', () => {
    const roleActions = actionsForEntityType('ROLE').map((action) => action.value);
    expect(roleActions).toContain('role.assign_permission');
    expect(roleActions).not.toContain('user.invite');
    expect(actionsForEntityType(undefined).length).toBeGreaterThan(roleActions.length);
  });

  // BG-01: a withdrawal writes `branch.withdraw` beside the FSM's `branch.return_for_changes`.
  it('names the branch return, withdrawal and discard', () => {
    expect(actionLabel('branch.return_for_changes')).toBe('Returned branch for changes');
    expect(actionLabel('branch.withdraw')).toBe('Withdrew branch');
    expect(actionLabel('branch.discard')).toBe('Discarded branch draft');
    expect(actionsForEntityType('BRANCH').map((action) => action.value)).toEqual(
      expect.arrayContaining(['branch.return_for_changes', 'branch.withdraw', 'branch.discard']),
    );
  });

  it('names the invitation retry and resend, on the user (BG-11)', () => {
    expect(actionLabel('user.invitation_retry')).toBe('Retried identity provisioning');
    expect(actionLabel('user.invitation_resend')).toBe('Resent invitation');
    // Recorded only when the resent email fails (platform #730), so it doesn't say "Sent".
    expect(actionLabel('user.keycloak_invitation_email')).toBe('Identity invitation email');
    expect(actionsForEntityType('USER').map((action) => action.value)).toEqual(
      expect.arrayContaining(['user.invitation_retry', 'user.invitation_resend']),
    );
  });

  it('names what happens to a member of the society, apart from a staff membership (#532)', () => {
    expect(entityTypeLabel('MEMBER')).toBe('Member');
    expect(entityTypeLabel('MEMBERSHIP')).toBe('Membership');
    expect(actionsForEntityType('MEMBER')).toEqual([
      expect.objectContaining({ value: 'member.capture', label: 'Captured member' }),
      expect.objectContaining({ value: 'member.amend', label: 'Amended member' }),
      ...[
        ['member.submit', 'Submitted application'],
        ['member.complete_verification', 'Completed identity checks'],
        ['member.return', 'Returned application'],
        ['member.reject', 'Rejected application'],
        ['member.approve', 'Approved application'],
        ['member.admit', 'Admitted member'],
        ['member.withdraw', 'Withdrew application'],
        ['member.change_propose', 'Proposed member change'],
        ['member.change_withdraw', 'Withdrew member change'],
        ['member.change_reject', 'Rejected member change'],
        ['member.change_approve', 'Approved member change'],
        ['member.change_document_upload', 'Added document to member change'],
        ['member.change_document_remove', 'Removed document from member change'],
        ['member.kyc_review_submit', 'Submitted KYC review'],
        ['member.kyc_review_withdraw', 'Withdrew KYC review'],
        ['member.kyc_review_approve', 'Approved KYC review'],
        ['member.kyc_review_return', 'Returned KYC review'],
      ].map(([value, label]): unknown => expect.objectContaining({ value, label })),
      expect.objectContaining({
        value: 'member.identifiers_replace',
        label: 'Changed identity numbers and contacts',
      }),
      expect.objectContaining({
        value: 'member.identifier_verify',
        label: 'Checked identity number',
      }),
      expect.objectContaining({
        value: 'member.identifier_search',
        label: 'Searched members by identity number or contact',
      }),
      expect.objectContaining({
        value: 'member.related_parties_replace',
        label: 'Changed next of kin and nominees',
      }),
      ...[
        ['member.employments_replace', 'Changed employment'],
        ['member.signatories_replace', 'Changed signatories'],
        ['member.document_upload', 'Added document'],
        ['member.document_update', 'Changed document details'],
        ['member.document_remove', 'Removed document'],
        ['member.document_view', 'Opened document'],
        ['member.consent_record', 'Recorded consent'],
        ['data_subject_request.open', 'Recorded data request'],
        ['data_subject_request.complete', 'Completed data request'],
        ['data_subject_request.refuse', 'Refused data request'],
        ['member.data_export', 'Exported personal data'],
        ['member.erase', 'Erased personal data'],
      ].map(([value, label]): unknown => expect.objectContaining({ value, label })),
    ]);
  });

  it('names an employer’s proposals and their decisions (#540)', () => {
    expect(entityTypeLabel('EMPLOYER')).toBe('Employer');
    expect(actionsForEntityType('EMPLOYER').map(({ value, label }) => [value, label])).toEqual([
      ['employer.create', 'Registered employer'],
      ['employer.change', 'Proposed employer change'],
      ['employer.deactivate', 'Proposed employer deactivation'],
      ['employer.reactivate', 'Proposed employer reactivation'],
      ['employer.approve', 'Approved employer proposal'],
      ['employer.reject', 'Rejected employer proposal'],
      ['employer.withdraw', 'Withdrew employer proposal'],
    ]);
  });

  it('names a message template change (#536)', () => {
    expect(entityTypeLabel('NOTIFICATION_TEMPLATE')).toBe('Message template');
    expect(actionsForEntityType('NOTIFICATION_TEMPLATE')).toEqual([
      expect.objectContaining({
        value: 'notification_template.manage',
        label: 'Changed message template',
      }),
      expect.objectContaining({
        value: 'notification_default_template.manage',
        label: 'Changed default message template',
      }),
    ]);
  });

  it('names a by-law proposal and its decisions (#534)', () => {
    expect(entityTypeLabel('BYLAW_POLICY_VERSION')).toBe('By-laws');
    expect(actionsForEntityType('BYLAW_POLICY_VERSION').map((action) => action.label)).toEqual([
      'Proposed by-laws',
      'Approved by-laws',
      'Rejected by-laws',
      'Withdrew by-laws',
    ]);
  });

  it('names a branch edit (BG-13)', () => {
    expect(actionLabel('branch.update')).toBe('Edited branch');
    expect(actionsForEntityType('BRANCH').map((action) => action.value)).toContain('branch.update');
  });

  it('names a re-invitation on its membership (BG-28)', () => {
    expect(actionLabel('membership.reinvite')).toBe('Re-invited member');
    expect(actionsForEntityType('MEMBERSHIP').map((action) => action.value)).toContain(
      'membership.reinvite',
    );
  });

  it('names a membership edit (BG-17)', () => {
    expect(actionLabel('membership.update')).toBe('Edited membership');
    expect(actionsForEntityType('MEMBERSHIP').map((action) => action.value)).toContain(
      'membership.update',
    );
  });

  it('labels entity types', () => {
    expect(entityTypeLabel('USER_ROLE_ASSIGNMENT')).toBe('Role assignment');
    expect(entityTypeLabel('GL_ACCOUNT')).toBe('Gl account');
  });

  it('covers the deprovisioning and deactivation revocation actions', () => {
    const byValue = new Map(AUDIT_ACTIONS.map((action) => [action.value, action]));
    expect(byValue.get('organisation.deprovision_assignment_revoked')).toMatchObject({
      entityType: 'ORGANISATION',
    });
    expect(byValue.get('user.deactivation_assignment_revoked')).toMatchObject({
      entityType: 'USER_ROLE_ASSIGNMENT',
    });
  });

  it('has no duplicate action values (they key MenuItem options in the Action select)', () => {
    const values = AUDIT_ACTIONS.map((action) => action.value);
    expect(new Set(values).size).toBe(values.length);
  });

  it('appends a selected action the narrowed list lacks, without duplicating a listed one', () => {
    expect(actionsForEntityType('MEMBERSHIP', 'user.invite')).toContainEqual({
      value: 'user.invite',
      label: 'Invited user',
    });
    expect(actionsForEntityType(undefined, 'user_account.invite')).toContainEqual({
      value: 'user_account.invite',
      label: 'User account: invite',
    });
    expect(actionsForEntityType('MEMBERSHIP', 'membership.suspend')).toHaveLength(
      actionsForEntityType('MEMBERSHIP').length,
    );
    expect(actionsForEntityType('ROLE', 'role.create')).toHaveLength(
      actionsForEntityType('ROLE').length,
    );
  });
});

describe('audit vocabulary: new names', () => {
  it('labels the actions written since the platform moved them', () => {
    expect(actionLabel('user_account.suspend')).toBe('Suspended account');
    expect(actionLabel('api.access_denied')).toBe('Access denied');
    expect(actionLabel('audit.export')).toBe('Exported audit events');
    expect(actionLabel('role.archive')).toBe('Archived role');
    expect(entityTypeLabel('API_ROUTE')).toBe('Request');
  });

  it('files suspend and reactivate under MEMBERSHIP', () => {
    const values = actionsForEntityType('MEMBERSHIP').map((action) => action.value);
    expect(values).toEqual(expect.arrayContaining(['membership.suspend', 'membership.reactivate']));
  });
});
