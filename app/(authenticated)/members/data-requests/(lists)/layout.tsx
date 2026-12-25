import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { DATA_REQUESTS_PATH } from '@/modules/members/data-requests/request-rules';
import { membersWorkspace } from '@/modules/members/members-module';
import { DATA_REQUEST_VIEW } from '@/modules/members/members-permissions';

/** The data protection officer's two lists. The platform checks both tenant-wide. */
export default async function DataRequestsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const views = canTenantWide(holder, DATA_REQUEST_VIEW);
  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Data requests"
        description="What members ask about their own data, and when each answer is due. A request is recorded from the member's record."
      />
      {views ? (
        <>
          <RecordTabs
            label="Data request lists"
            tabs={[
              { href: DATA_REQUESTS_PATH, label: 'Requests' },
              { href: `${DATA_REQUESTS_PATH}/expired`, label: 'Records to erase' },
            ]}
          />
          <TabContent>{children}</TabContent>
        </>
      ) : (
        <Paper>
          <ForbiddenState />
        </Paper>
      )}
    </>
  );
}
