import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';
import { holdsAccountingAccess } from '@/modules/accounting/accounting-permissions';

/**
 * Accounting workspace gate. The platform context is redirected (the API rejects accounting
 * there); a tenant holder with no accounting read sees an inline forbidden state. An unresolved
 * context passes through: the authenticated layout sends it to context selection.
 */
export default async function AccountingLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsAccountingAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader eyebrow={accountingWorkspace.name} title="Accounting" />
        <ForbiddenState title="No accounting access" />
      </>
    );
  }
  return <>{children}</>;
}
