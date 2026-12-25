import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { landingPath } from '@/modules/home/landing';
import { readOrganisationAccess } from '@/modules/home/organisations-service';
import { homeModules } from '@/modules/home/tenant-modules';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Shows nothing: it sends a person who signed in or switched organisation to where they work. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function StartPage() {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { context, profile } = selected;
  if (context.module.id === platformAdministrationModule.id) redirect('/platform-admin');
  const modules = homeModules(permissionHolder(profile));
  // Only someone with a single module can be sent past Home, so only they need the lookup.
  const { platform } =
    modules.length === 1
      ? await readOrganisationAccess(context.organization.id)
      : { platform: null };
  redirect(landingPath(modules, platform !== null));
}
