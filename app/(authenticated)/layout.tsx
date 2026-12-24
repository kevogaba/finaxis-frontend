import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { getAuthenticatedUser } from '@/auth/get-authenticated-user';
import { getCurrentContextProfile, profileToFinaxisUser } from '@/auth/context-service';
import { contextSelectionRedirectPath } from '@/auth/context-selection-redirect';
import { can, canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
import { serverEnv } from '@/config/env.server';
import { AppShell } from '@/components/shell/app-shell';
import { GlobalSearch } from '@/components/shell/global-search';
import { PlatformNotifications } from '@/components/shell/platform-notifications';
import { TenantNotifications } from '@/components/shell/tenant-notifications';
import {
  NAV_COLLAPSED_COOKIE,
  NAV_COLLAPSED_VALUE,
} from '@/components/shell/navigation-preferences';
import {
  ACCOUNTING_ANY_BRANCH_CODES,
  holdsAccountingAccess,
} from '@/modules/accounting/accounting-permissions';
import { BusinessDateIndicator } from '@/modules/administration/business-date/components/business-date-indicator';
import {
  holdsMembersAccess,
  MEMBERS_ANY_BRANCH_CODES,
} from '@/modules/members/members-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

export default async function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const requestHeaders = await headers();
  const sessionUser = await getAuthenticatedUser(requestHeaders);

  if (!sessionUser) {
    redirect('/login?reason=session_expired');
  }

  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') {
    redirect(contextSelectionRedirectPath(requestHeaders));
  }

  const navCollapsed = (await cookies()).get(NAV_COLLAPSED_COOKIE)?.value === NAV_COLLAPSED_VALUE;

  const user = profileToFinaxisUser(selectedContext.profile, sessionUser);
  // Tenant contexts only: the platform context can't call tenant routes (spec §11). The read is
  // checked tenant-wide (BG-33).
  const isPlatformContext = selectedContext.context.module.id === platformAdministrationModule.id;
  const showBusinessDate = !isPlatformContext && canTenantWide(user, 'business_date.view');
  const holder = permissionHolder(selectedContext.profile);
  // BG-03: the target-aware reads answer a branch-scoped grant at All branches too. Only the codes
  // held anywhere reach the shell, never where the branch grants are held.
  const heldAtAnyBranch = [
    'branch.view',
    ...ACCOUNTING_ANY_BRANCH_CODES,
    ...MEMBERS_ANY_BRANCH_CODES,
  ].filter((code) => canAnywhere(holder, code));
  // Accounting and Members are tenant workspaces: the platform context can't call their routes.
  const viewsAccounting = !isPlatformContext && holdsAccountingAccess(holder);
  const viewsMembers = !isPlatformContext && holdsMembersAccess(holder);

  return (
    <AppShell
      user={user}
      context={selectedContext.context}
      initialNavCollapsed={navCollapsed}
      platformOrganisationId={serverEnv.PLATFORM_ORGANISATION_ID}
      heldAtAnyBranch={heldAtAnyBranch}
      viewsAccounting={viewsAccounting}
      viewsMembers={viewsMembers}
      businessDate={
        showBusinessDate ? (
          <Suspense fallback={null}>
            <BusinessDateIndicator />
          </Suspense>
        ) : null
      }
      search={{ administration: <GlobalSearch canOpenMembers={can(user, 'user.view')} /> }}
      notifications={{
        administration: <TenantNotifications />,
        accounting: <TenantNotifications />,
        members: <TenantNotifications />,
        'platform-administration': <PlatformNotifications />,
      }}
    >
      {children}
    </AppShell>
  );
}
