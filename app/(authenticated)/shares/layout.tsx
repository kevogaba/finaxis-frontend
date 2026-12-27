import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { sharesWorkspace } from '@/modules/shares/shares-module';
import { holdsSharesAccess } from '@/modules/shares/shares-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Shares workspace gate, as Members'. The platform context is redirected (the API rejects its
 * share reads); a tenant holder without a share permission sees an inline forbidden state. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function SharesLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsSharesAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader eyebrow={sharesWorkspace.name} title="Shares" />
        <ForbiddenState title="No shares access" />
      </>
    );
  }
  return <>{children}</>;
}
