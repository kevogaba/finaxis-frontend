import { canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { DATA_REQUESTS_PATH } from './data-requests/request-rules';
import { EMPLOYERS_PATH } from './employers/employer-rules';
import { EMPLOYER_VIEW, MEMBER_VIEW } from './members-permissions';

/** Where the workspace opens: the first of its lists the holder may read. For a holder
 * `holdsMembersAccess` admits, so the last one needs no check. */
export function membersLanding(holder: PermissionHolder): string {
  if (canAnywhere(holder, MEMBER_VIEW)) return '/members';
  return canAnywhere(holder, EMPLOYER_VIEW) ? EMPLOYERS_PATH : DATA_REQUESTS_PATH;
}
