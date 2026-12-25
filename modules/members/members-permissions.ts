import { canAnywhere, type PermissionHolder } from '@/auth/permissions';

/** The read every members page needs. Not `membership.view`, which is a staff user's access. */
export const MEMBER_VIEW = 'member.view';

/** Starting an application, and changing a draft its holder started. */
export const MEMBER_CAPTURE = 'member.capture';

/** Opening a member's documents, other than a photo and a signature. */
export const MEMBER_DOCUMENT_VIEW = 'member_document.view';

/** Recording what a member agrees to or refuses. */
export const CONSENT_RECORD = 'member_consent.record';

/** The read of the employers list and its records. An employer has no branch. */
export const EMPLOYER_VIEW = 'employer.view';

/** The reads that open the workspace. A BRANCH grant at any branch counts (BG-03). */
export const MEMBERS_ANY_BRANCH_CODES: readonly string[] = [MEMBER_VIEW, EMPLOYER_VIEW];

/** Whether the holder sees the Members workspace: one of its reads, tenant-wide or at any branch. */
export function holdsMembersAccess(holder: PermissionHolder): boolean {
  return MEMBERS_ANY_BRANCH_CODES.some((code) => canAnywhere(holder, code));
}
