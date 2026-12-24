import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { membersWorkspace } from '@/modules/members/members-module';
import type { ApplicationContextModule } from '@/config/application-context';

/** A workspace the shell can show: a context module, or a route-level one (Accounting, Members). */
export type WorkspaceId = ApplicationContextModule['id'] | 'accounting' | 'members';

export interface Workspace {
  id: WorkspaceId;
  name: string;
}

/**
 * The workspace a pathname belongs to. `/accounting` and `/members`, with their pages, are workspaces
 * inside the tenant context; every other path is the context's own module (the shell picks its
 * navigation from the pathname, not from `ApplicationContextModule`).
 */
export function resolveWorkspace(
  pathname: string,
  contextModule: ApplicationContextModule,
): Workspace {
  for (const workspace of [accountingWorkspace, membersWorkspace]) {
    const root = `/${workspace.id}`;
    if (pathname === root || pathname.startsWith(`${root}/`)) return workspace;
  }
  return { id: contextModule.id, name: contextModule.name };
}
