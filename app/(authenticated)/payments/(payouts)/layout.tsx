import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsAllPayoutAccounts } from '@/modules/payments/payments-permissions';

/** Money on its way to members, and where each of them is paid. */
export default async function PayoutsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsAllPayoutAccounts(holder)) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Paying members" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Paying members"
        description="The bank accounts and phone numbers members are paid on. A new one is proposed on the member's own record."
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
