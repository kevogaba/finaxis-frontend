import { canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

/** The read every members page needs. Not `membership.view`, which is a staff user's access. */
export const MEMBER_VIEW = 'member.view';

/** Starting an application, and changing a draft its holder started. */
export const MEMBER_CAPTURE = 'member.capture';

/** Checking the identity numbers of an application somebody else started. */
export const MEMBER_IDENTITY_VERIFY = 'member_identity.verify';

/** Deciding an application, and withdrawing somebody else's. */
export const MEMBER_APPROVE = 'member.approve';

/** Deciding on a change somebody else proposed to an admitted member. */
export const MEMBER_CHANGE_APPROVE = 'member_change.approve';

/** Asking to suspend, lift, reactivate or let a member leave, and deciding on the first three. */
export const MEMBER_STATUS_CHANGE = 'member_status.change';
export const MEMBER_STATUS_APPROVE = 'member_status.approve';
export const MEMBER_EXIT_APPROVE = 'member_exit.approve';

/** Opening a member's documents, other than a photo and a signature. */
export const MEMBER_DOCUMENT_VIEW = 'member_document.view';

/** Recording what a member agrees to or refuses. */
export const CONSENT_RECORD = 'member_consent.record';

/** What members ask about their own data: read, answered, and an erasure approved. All three are
 * checked tenant-wide. */
export const DATA_REQUEST_VIEW = 'data_subject_request.view';
export const DATA_REQUEST_MANAGE = 'data_subject_request.manage';
export const DATA_REQUEST_APPROVE = 'data_subject_request.approve';

/** The read of the employers list and its records. An employer has no branch. */
export const EMPLOYER_VIEW = 'employer.view';

/** Uploading members from an older system, and deciding on such a file. Either one reads the
 * imports. The platform checks both with `member.view`, tenant-wide. */
export const MEMBER_IMPORT = 'member.import';
export const MEMBER_IMPORT_APPROVE = 'member.import_approve';

/** The reads that open the workspace. A BRANCH grant at any branch counts (BG-03). */
export const MEMBERS_ANY_BRANCH_CODES: readonly string[] = [MEMBER_VIEW, EMPLOYER_VIEW];

/** Whether the holder sees the Members workspace: one of its reads, tenant-wide or at any branch, or
 * the data requests, which only a tenant-wide grant opens. */
export function holdsMembersAccess(holder: PermissionHolder): boolean {
  return (
    MEMBERS_ANY_BRANCH_CODES.some((code) => canAnywhere(holder, code)) ||
    canTenantWide(holder, DATA_REQUEST_VIEW)
  );
}
