import type { ReactNode } from 'react';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { NOTICES_PATH, WITHDRAWALS_PATH } from '@/modules/deposits/withdrawals/withdrawal-rules';

/** Savings taken out, and the large withdrawals members announced. */
export default function WithdrawalsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Withdrawals"
        description="Money members took out of their savings, and where it is now."
      />
      <RecordTabs
        label="Withdrawals and notices"
        tabs={[
          { href: WITHDRAWALS_PATH, label: 'Withdrawals' },
          { href: NOTICES_PATH, label: 'Notice given' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
