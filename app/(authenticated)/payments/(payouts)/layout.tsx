import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import {
  viewsAllPayoutAccounts,
  viewsPaymentFiles,
  viewsPayouts,
} from '@/modules/payments/payments-permissions';
import { PAYOUT_ACCOUNTS_PATH } from '@/modules/payments/payout-accounts/payout-account-rules';
import {
  NEW_PAYMENT_FILE_PATH,
  PAYMENT_FILES_PATH,
  preparesFiles,
} from '@/modules/payments/payment-files/payment-file-rules';
import { PAYOUTS_PATH } from '@/modules/payments/payouts/payout-rules';
import { WRITTEN_CHEQUES_PATH } from '@/modules/payments/written-cheques/written-cheque-rules';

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
        actions={
          preparesFiles(holder) && (
            <SectionHeaderActions
              subject="paying members"
              tabs={[PAYOUTS_PATH, PAYMENT_FILES_PATH].map((path) => ({
                path,
                primary: {
                  id: 'new-file',
                  label: 'Make a payment file',
                  href: NEW_PAYMENT_FILE_PATH,
                },
              }))}
            />
          )
        }
      />
      <RecordTabs
        label="Paying members"
        tabs={[
          { href: PAYOUTS_PATH, label: 'Payouts' },
          // Payment files and where members are paid are read tenant-wide only.
          ...(viewsPaymentFiles(holder)
            ? [{ href: PAYMENT_FILES_PATH, label: 'Payment files' }]
            : []),
          { href: WRITTEN_CHEQUES_PATH, label: 'Cheques written' },
          ...(viewsAllPayoutAccounts(holder)
            ? [{ href: PAYOUT_ACCOUNTS_PATH, label: 'Where members are paid' }]
            : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
