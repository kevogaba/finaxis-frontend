import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import {
  canProposeThresholds,
  canReadThresholds,
  THRESHOLDS_PATH,
} from '@/modules/accounting/balance-watch/threshold-rules';
import {
  canReadTemplates,
  TEMPLATES_PATH,
} from '@/modules/accounting/chart-templates/template-rules';
import { canCreateAccount } from '@/modules/accounting/chart/chart-rules';
import {
  canReadClassifications,
  UNCLASSIFIED_PATH,
} from '@/modules/accounting/classification/classification-rules';

const ACCOUNTS_PATH = '/accounting/accounts';

/** The chart's header and tabs, shared by its lists. Each tab shows only to someone who may read it. */
export default async function ChartTabsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const tabs = [
    ...(holdsAccountingCode(holder, 'gl_account.view')
      ? [{ href: ACCOUNTS_PATH, label: 'Accounts' }]
      : []),
    ...(canReadClassifications(holder)
      ? [{ href: UNCLASSIFIED_PATH, label: 'Unclassified accounts' }]
      : []),
    ...(canReadThresholds(holder) ? [{ href: THRESHOLDS_PATH, label: 'Balance watch' }] : []),
    ...(canReadTemplates(holder) ? [{ href: TEMPLATES_PATH, label: 'Templates' }] : []),
  ];
  const actions = [
    ...(canCreateAccount(holder)
      ? [
          {
            path: ACCOUNTS_PATH,
            primary: { id: 'new-account', label: 'New account', href: `${ACCOUNTS_PATH}/new` },
          },
        ]
      : []),
    ...(canProposeThresholds(holder)
      ? [
          {
            path: THRESHOLDS_PATH,
            primary: { id: 'propose', label: 'Propose threshold', href: `${THRESHOLDS_PATH}/new` },
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        eyebrow={accountingWorkspace.name}
        title="Chart of accounts"
        description="Every general ledger account, how it is reported and which balances are watched."
        actions={
          actions.length > 0 ? (
            <SectionHeaderActions subject="chart of accounts" tabs={actions} />
          ) : undefined
        }
      />
      {tabs.length > 0 && <RecordTabs label="Chart of accounts sections" tabs={tabs} />}
      <TabContent>{children}</TabContent>
    </>
  );
}
