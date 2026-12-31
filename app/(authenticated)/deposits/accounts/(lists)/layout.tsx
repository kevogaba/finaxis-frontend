import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { OpenAccountAction } from '@/modules/deposits/accounts/components/open-account-action';
import { opensAccounts } from '@/modules/deposits/accounts/deposit-account-rules';
import { accountFamilies } from '@/modules/deposits/deposits-permissions';
import { familyInfo } from '@/modules/deposits/families';

/** Every member's accounts, a tab for each family the reader may see. */
export default async function DepositAccountsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Accounts"
        description="What each member saves. Savings can be taken out. Member deposits are paid back only when the member leaves."
        actions={opensAccounts(holder) && <OpenAccountAction />}
      />
      <RecordTabs
        label="Families of accounts"
        tabs={accountFamilies(holder).map((family) => ({
          href: familyInfo(family).accountsPath,
          label: familyInfo(family).name,
        }))}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
