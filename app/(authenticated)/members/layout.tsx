import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { membersWorkspace } from '@/modules/members/members-module';
import { holdsMembersAccess } from '@/modules/members/members-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Members workspace gate, as Accounting's. The platform context is redirected (the API rejects its
 * member reads); a tenant holder without `member.view` anywhere sees an inline forbidden state. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function MembersLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsMembersAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader eyebrow={membersWorkspace.name} title="Members" />
        <ForbiddenState title="No members access" />
      </>
    );
  }
  return <>{children}</>;
}
