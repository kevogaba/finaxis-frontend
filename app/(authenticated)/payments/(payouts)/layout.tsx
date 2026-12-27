import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsAllPayoutAccounts, viewsPayouts } from '@/modules/payments/payments-permissions';
import { PAYOUT_ACCOUNTS_PATH } from '@/modules/payments/payout-accounts/payout-account-rules';
import { PAYOUTS_PATH } from '@/modules/payments/payouts/payout-rules';

/** Money on its way to members, and where each of them is paid: one header, a tab for each. */
export default async function PayoutsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsPayouts(holder)) {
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
        description="Money the institution owes members and how it leaves, and the accounts it goes to."
      />
      <RecordTabs
        label="Paying members"
        tabs={[
          { href: PAYOUTS_PATH, label: 'Payouts' },
          // Every member's accounts are read tenant-wide only.
          ...(viewsAllPayoutAccounts(holder)
            ? [{ href: PAYOUT_ACCOUNTS_PATH, label: 'Where members are paid' }]
            : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
