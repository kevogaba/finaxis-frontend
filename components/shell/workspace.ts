import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import type { ApplicationContextModule } from '@/config/application-context';

/** A workspace the shell can show: a context module, or the route-level Accounting workspace. */
export type WorkspaceId = ApplicationContextModule['id'] | 'accounting';

export interface Workspace {
  id: WorkspaceId;
  name: string;
}

/**
 * The workspace a pathname belongs to. `/accounting` and its pages are the Accounting workspace
 * inside the tenant context; every other path is the context's own module (the shell picks its
 * navigation from the pathname, not from `ApplicationContextModule`).
 */
export function resolveWorkspace(
  pathname: string,
  contextModule: ApplicationContextModule,
): Workspace {
  if (pathname === '/accounting' || pathname.startsWith('/accounting/')) {
    return accountingWorkspace;
  }
  return { id: contextModule.id, name: contextModule.name };
}
