import { withViews } from './permission-views';
import { canAllAtBranch, canAllTenantWide, type PermissionHolder } from './permissions';

/** Where the holder may decide what `code` decides: the branches where every code is held. */
export function decidesAt(holder: PermissionHolder, code: string): 'all' | string[] {
  const codes = withViews([code]);
  if (canAllTenantWide(holder, codes)) return 'all';
  const granted = new Set(codes.flatMap((each) => holder.branchPermissions?.[each] ?? []));
  return [...granted].filter((branchId) => canAllAtBranch(holder, codes, branchId));
}
