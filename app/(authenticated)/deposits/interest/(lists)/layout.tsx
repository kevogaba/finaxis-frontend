import type { ReactNode } from 'react';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { InterestListActions } from '@/modules/deposits/interest/components/interest-list-actions';
import { INTEREST_PATH, LEAVING_RATES_PATH } from '@/modules/deposits/interest/interest-rules';

/** The interest of whole years, and the rates for members who leave before one is declared. */
export default function InterestLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Yearly interest"
        description="What the SACCO pays on member deposits for a whole year. Savings earn theirs every day."
        actions={<InterestListActions />}
      />
      <RecordTabs
        label="Yearly interest and rates"
        tabs={[
          { href: INTEREST_PATH, label: 'Yearly interest' },
          { href: LEAVING_RATES_PATH, label: 'Rate for people who leave' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
