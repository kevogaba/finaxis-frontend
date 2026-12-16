import 'server-only';
import { listGlobalUsers } from './global-user-service';
import { DEFAULT_GLOBAL_USER_SORT } from './global-user-query';
import type { TenantUserOption } from '@/modules/administration/users/user-option';

const SEARCH_SIZE = 10;

/** First page only of `GET /platform/users?q=` (the account directory), in the picker's shape.
 * The picker's `membershipStatus` carries the account's own status here. */
export async function searchGlobalUsers(q: string): Promise<TenantUserOption[]> {
  const page = await listGlobalUsers({
    q: q || undefined,
    sort: DEFAULT_GLOBAL_USER_SORT,
    page: 0,
    size: SEARCH_SIZE,
  });
  return page.items.map((user) => ({
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    username: user.username,
    membershipStatus: user.userStatus,
  }));
}
