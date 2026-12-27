import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { holdsPaymentsAccess } from '@/modules/payments/payments-permissions';
import { platformAdministrationModule } from '@/modules/platform-administration/platform-administration-module';

/**
 * Payments workspace gate, as Members'. The platform context is redirected (the API rejects its
 * payment reads); a tenant holder without a payments permission sees an inline forbidden state. An
 * unresolved context passes through: the authenticated layout sends it to context selection.
 */
export default async function PaymentsLayout({ children }: { children: ReactNode }) {
  const selectedContext = await getCurrentContextProfile();
  if (selectedContext.kind !== 'resolved') return <>{children}</>;
  if (selectedContext.context.module.id === platformAdministrationModule.id) {
    redirect('/platform-admin');
  }
  if (!holdsPaymentsAccess(permissionHolder(selectedContext.profile))) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Payments" />
        <ForbiddenState title="No payments access" />
      </>
    );
  }
  return <>{children}</>;
}
