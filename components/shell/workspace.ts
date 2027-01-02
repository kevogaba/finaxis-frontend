import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { depositsWorkspace } from '@/modules/deposits/deposits-module';
import { loansWorkspace } from '@/modules/lending/loans-module';
import { membersWorkspace } from '@/modules/members/members-module';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { sharesWorkspace } from '@/modules/shares/shares-module';
import { HOME_PATH, START_PATH } from '@/modules/home/landing';
import type { ApplicationContextModule } from '@/config/application-context';

/** A workspace the shell can show: a context module, a route-level one (Accounting, Members, Shares,
 * Deposits and savings, Loans, Payments), or Home, which belongs to no module and has no navigation of its own. */
export type WorkspaceId =
  | ApplicationContextModule['id']
  | 'accounting'
  | 'members'
  | 'shares'
  | 'deposits'
  | 'loans'
  | 'payments'
  | 'home';

export interface Workspace {
  id: WorkspaceId;
  name: string;
}

const homeWorkspace: Workspace = { id: 'home', name: 'Home' };

/**
 * The workspace a pathname belongs to. `/accounting`, `/members`, `/shares`, `/deposits`, `/loans` and `/payments`, with their pages,
 * are workspaces inside the tenant context; every other path is the context's own module (the shell picks its
 * navigation from the pathname, not from `ApplicationContextModule`).
 */
export function resolveWorkspace(
  pathname: string,
  contextModule: ApplicationContextModule,
): Workspace {
  // `/start` only redirects; until it does, it has no module either.
  if (pathname === HOME_PATH || pathname === START_PATH) return homeWorkspace;
  for (const workspace of [
    accountingWorkspace,
    membersWorkspace,
    sharesWorkspace,
    depositsWorkspace,
    loansWorkspace,
    paymentsWorkspace,
  ]) {
    const root = `/${workspace.id}`;
    if (pathname === root || pathname.startsWith(`${root}/`)) return workspace;
  }
  return { id: contextModule.id, name: contextModule.name };
}
