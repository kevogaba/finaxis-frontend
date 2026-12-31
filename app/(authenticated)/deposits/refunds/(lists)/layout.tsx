import type { ReactNode } from 'react';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { OFFSETS_PATH, REFUNDS_PATH } from '@/modules/deposits/leaving/leaving-rules';

/** Money that left for good: paid back to members who left, or used to pay a loan. */
export default function RefundsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Refunds and loan offsets"
        description="What members who left were paid back, and loans paid from deposits or savings."
      />
      <RecordTabs
        label="Refunds and loan offsets"
        tabs={[
          { href: REFUNDS_PATH, label: 'Refunds' },
          { href: OFFSETS_PATH, label: 'Loan offsets' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
