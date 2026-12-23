import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import {
  canProposeRates,
  canReadRates,
  RATES_PATH,
} from '@/modules/accounting/exchange-rates/rate-rules';
import {
  canProposeTolerances,
  TOLERANCES_PATH,
} from '@/modules/accounting/exchange-rates/tolerance-rules';

/** The exchange rates' header and tabs, shared by the rates and the tolerances. */
export default async function ExchangeRatesTabsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const actions = [
    ...(canProposeRates(holder)
      ? [
          {
            path: RATES_PATH,
            primary: { id: 'propose', label: 'Propose rates', href: `${RATES_PATH}/new` },
          },
        ]
      : []),
    ...(canProposeTolerances(holder)
      ? [
          {
            path: TOLERANCES_PATH,
            primary: { id: 'propose', label: 'Propose tolerance', href: `${TOLERANCES_PATH}/new` },
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        eyebrow={accountingWorkspace.name}
        title="Exchange rates"
        description="The approved rates that journals are checked against and foreign-currency balances are revalued at. Each rate says how much of your functional currency one unit of the other currency is worth."
        actions={
          actions.length > 0 ? (
            <SectionHeaderActions subject="exchange rates" tabs={actions} />
          ) : undefined
        }
      />
      {canReadRates(holder) && (
        <RecordTabs
          label="Exchange rates sections"
          tabs={[
            { href: RATES_PATH, label: 'Rates' },
            { href: TOLERANCES_PATH, label: 'Tolerances' },
          ]}
        />
      )}
      <TabContent>{children}</TabContent>
    </>
  );
}
