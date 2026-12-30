import type { ReactNode } from 'react';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import {
  BUSINESS_DATE_PATH,
  OVERRIDES_PATH,
} from '@/modules/administration/business-date/override-rules';

/** The operating date's shell: the page's only h1, today and the requests to end a day anyway. */
export default function BusinessDateLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Business date"
        description="The institution's operating date and its close-of-business cycle."
      />
      <RecordTabs
        label="Business date"
        tabs={[
          { href: BUSINESS_DATE_PATH, label: 'Today' },
          { href: OVERRIDES_PATH, label: 'Requests' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
