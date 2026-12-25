import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { getAuthenticatedUser } from '@/auth/get-authenticated-user';
import { PageStack } from '@/components/data-display/page-stack';
import type { ApplicationContextOrganization } from '@/config/application-context';
import { serverEnv } from '@/config/env.server';
import { BusinessDay, Greeting } from '@/modules/home/components/greeting';
import { ModuleBoard } from '@/modules/home/components/module-board';
import { NoPermissions } from '@/modules/home/components/no-permissions';
import { PlatformCard } from '@/modules/home/components/platform-card';
import { WaitingAction, WaitingLine } from '@/modules/home/components/waiting-work';
import { readOrganisationAccess } from '@/modules/home/organisations-service';
import { homeModules, type HomeModule } from '@/modules/home/tenant-modules';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

export const metadata: Metadata = { title: 'Home' };

async function PlatformAccess({ organization }: { organization: ApplicationContextOrganization }) {
  const { platform } = await readOrganisationAccess(organization.id);
  return platform === null ? null : (
    <PlatformCard
      platformOrganisationId={serverEnv.PLATFORM_ORGANISATION_ID}
      platformName={platform}
      organisationName={organization.name}
    />
  );
}

function Modules({ modules }: { modules: readonly HomeModule[] }) {
  return (
    <Box component="section" aria-labelledby="modules-heading" sx={{ display: 'grid', gap: 3 }}>
      <Typography id="modules-heading" component="h2" variant="h5">
        Where would you like to work?
      </Typography>
      <ModuleBoard
        labelledBy="modules-heading"
        modules={modules.map((module) => ({
          ...module,
          line: (
            <Suspense fallback={module.description}>
              <WaitingLine id={module.id} description={module.description} />
            </Suspense>
          ),
          action: (
            <Suspense fallback={null}>
              <WaitingAction id={module.id} />
            </Suspense>
          ),
        }))}
      />
    </Box>
  );
}

/** Where everyone starts inside a society: whom it greets, where they work, and what they can open. */
export default async function HomePage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { context, profile } = selected;
  if (context.module.id === platformAdministrationModule.id) redirect('/platform-admin');
  const holder = permissionHolder(profile);
  const modules = homeModules(holder);
  const { organization, branch } = context;
  // Without a module, whether there is platform access decides what the page says, so it waits.
  const access = modules.length === 0 ? await readOrganisationAccess(organization.id) : null;

  return (
    <Box sx={{ width: '100%', maxWidth: 1080, mx: 'auto' }}>
      <PageStack>
        <Greeting
          fullName={profile.full_name}
          organisationName={organization.name}
          branchName={branch?.name ?? null}
        >
          {canTenantWide(holder, 'business_date.view') && (
            <Suspense fallback={null}>
              <BusinessDay />
            </Suspense>
          )}
        </Greeting>
        {modules.length > 0 && <Modules modules={modules} />}
        {access?.platform === null && (
          <NoPermissions
            organisationName={organization.name}
            email={profile.email ?? (await getAuthenticatedUser(await headers()))?.email ?? ''}
            canSwitch={access.hasOthers || profile.branches.length > 1}
          />
        )}
        <Suspense fallback={null}>
          <PlatformAccess organization={organization} />
        </Suspense>
        {access?.platform !== null && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Something missing? Your SACCO&apos;s administrator decides which modules you can open.
          </Typography>
        )}
      </PageStack>
    </Box>
  );
}
