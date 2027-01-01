import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { loansWorkspace } from '@/modules/lending/loans-module';
import { holdsLoansAccess } from '@/modules/lending/loans-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Loans workspace gate, as Deposits and savings'. The platform context is redirected (the API rejects its
 * loan reads); a tenant holder without a loan permission sees an inline forbidden state. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function LoansLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsLoansAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader title={loansWorkspace.name} />
        <ForbiddenState title="No loans access" />
      </>
    );
  }
  return <>{children}</>;
}
