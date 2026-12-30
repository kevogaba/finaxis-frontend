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
import { viewsTills } from '@/modules/payments/payments-permissions';
import { TELLER_APPROVALS_PATH } from '@/modules/payments/teller-approvals/teller-approval-rules';
import { managesTills, TILLS_PATH } from '@/modules/payments/tills/till-rules';
import { TRANSFERS_PATH } from '@/modules/payments/transfers/transfer-rules';

/** Where the cash is, and the cash on its way between tills: one header, a tab for each. */
export default async function CashLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsTills(holder)) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Tills and cash" />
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
        title="Tills and cash"
        description="Where each branch keeps its cash, who holds it now, cash on its way between tills, and what tellers ask to do above their limit."
        actions={
          managesTills(holder) && (
            <SectionHeaderActions
              subject="tills and cash"
              tabs={[
                {
                  path: TILLS_PATH,
                  primary: { id: 'new-till', label: 'New till', href: `${TILLS_PATH}/new` },
                },
              ]}
            />
          )
        }
      />
      <RecordTabs
        label="Tills and cash"
        tabs={[
          { href: TILLS_PATH, label: 'Tills and vaults' },
          { href: TRANSFERS_PATH, label: 'Cash between tills' },
          { href: TELLER_APPROVALS_PATH, label: 'Above a limit' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
