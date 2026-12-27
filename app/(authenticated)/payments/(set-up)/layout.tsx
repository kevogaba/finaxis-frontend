import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import {
  ACCOUNTS_PATH,
  proposesAccounts,
} from '@/modules/payments/accounts/settlement-account-rules';
import { LAYOUTS_PATH, managesLayouts } from '@/modules/payments/file-layouts/file-layout-rules';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsSettlementAccounts } from '@/modules/payments/payments-permissions';

/** Where money is kept, and how the files about it are laid out: one header, a tab for each. Both
 * take the same view. */
export default async function PaymentsSetUpLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsSettlementAccounts(holder)) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Accounts and layouts" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const actions = [
    {
      path: ACCOUNTS_PATH,
      primary: proposesAccounts(holder) && {
        id: 'new-account',
        label: 'New account',
        href: `${ACCOUNTS_PATH}/new`,
      },
    },
    {
      path: LAYOUTS_PATH,
      primary: managesLayouts(holder) && {
        id: 'new-layout',
        label: 'New layout',
        href: `${LAYOUTS_PATH}/new`,
      },
    },
  ].map(({ path, primary }) => ({ path, primary: primary || null }));
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Accounts and layouts"
        description="The bank accounts and floats money moves through, and how their files are laid out."
        actions={<SectionHeaderActions subject="accounts and layouts" tabs={actions} />}
      />
      <RecordTabs
        label="Accounts and layouts"
        tabs={[
          { href: ACCOUNTS_PATH, label: 'Bank accounts and floats' },
          { href: LAYOUTS_PATH, label: 'File layouts' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
