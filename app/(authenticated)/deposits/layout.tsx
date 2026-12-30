import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { depositsWorkspace } from '@/modules/deposits/deposits-module';
import { holdsDepositsAccess } from '@/modules/deposits/deposits-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Deposits and savings workspace gate, as Shares'. The platform context is redirected (the API rejects its
 * deposit reads); a tenant holder without a deposit permission sees an inline forbidden state. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function DepositsLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsDepositsAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader eyebrow={depositsWorkspace.name} title="Deposits and savings" />
        <ForbiddenState title="No deposits access" />
      </>
    );
  }
  return <>{children}</>;
}
