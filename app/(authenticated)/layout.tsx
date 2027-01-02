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
import { ACCOUNTING_ANY_BRANCH_CODES } from '@/modules/accounting/accounting-permissions';
import { BusinessDateIndicator } from '@/modules/administration/business-date/components/business-date-indicator';
import { homeModules, openableModules, type TenantModuleId } from '@/modules/home/tenant-modules';
import { DEPOSITS_ANY_BRANCH_CODES } from '@/modules/deposits/deposits-permissions';
import { LOANS_ANY_BRANCH_CODES } from '@/modules/lending/loans-permissions';
import { MEMBERS_ANY_BRANCH_CODES } from '@/modules/members/members-permissions';
import { PAYMENTS_ANY_BRANCH_CODES } from '@/modules/payments/payments-permissions';
import { SHARES_ANY_BRANCH_CODES } from '@/modules/shares/shares-permissions';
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
    'business_calendar.view',
    ...ACCOUNTING_ANY_BRANCH_CODES,
    ...DEPOSITS_ANY_BRANCH_CODES,
    ...LOANS_ANY_BRANCH_CODES,
    ...MEMBERS_ANY_BRANCH_CODES,
    ...PAYMENTS_ANY_BRANCH_CODES,
    ...SHARES_ANY_BRANCH_CODES,
  ].filter((code) => canAnywhere(holder, code));
  // The platform context can't call the tenant modules' routes, and its permissions say nothing about
  // a society's, so it offers Administration alone: the way back, through the context switcher.
  const openModules: TenantModuleId[] = isPlatformContext
    ? ['administration']
    : openableModules(holder);
  const search = <GlobalSearch canOpenMembers={can(user, 'user.view')} />;
  // The search finds Administration records, so Home has it only beside that module's card.
  const searchesFromHome = homeModules(holder).some(({ id }) => id === 'administration');

  return (
    <AppShell
      user={user}
      context={selectedContext.context}
      initialNavCollapsed={navCollapsed}
      platformOrganisationId={serverEnv.PLATFORM_ORGANISATION_ID}
      heldAtAnyBranch={heldAtAnyBranch}
      openModules={openModules}
      businessDate={
        showBusinessDate ? (
          <Suspense fallback={null}>
            <BusinessDateIndicator />
          </Suspense>
        ) : null
      }
      search={{ administration: search, home: searchesFromHome ? search : null }}
      notifications={{
        home: <TenantNotifications />,
        administration: <TenantNotifications />,
        accounting: <TenantNotifications />,
        members: <TenantNotifications />,
        shares: <TenantNotifications />,
        deposits: <TenantNotifications />,
        loans: <TenantNotifications />,
        payments: <TenantNotifications />,
        'platform-administration': <PlatformNotifications />,
      }}
    >
      {children}
    </AppShell>
  );
}
