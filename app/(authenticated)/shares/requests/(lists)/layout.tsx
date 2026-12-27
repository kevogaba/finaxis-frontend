import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import {
  OFFSETS_PATH,
  REQUESTS_PATH,
  REVERSALS_PATH,
} from '@/modules/shares/requests/request-rules';
import { viewsShareAccounts } from '@/modules/shares/shares-permissions';

/** What somebody asked to change about members' shares, a tab for each kind. */
export default async function ShareRequestsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow="Shares"
        title="Requests"
        description="What is waiting for a decision about members’ shares, and what was decided."
      />
      {viewsShareAccounts(holder) ? (
        <>
          <RecordTabs
            label="Kinds of request"
            tabs={[
              { href: REQUESTS_PATH, label: 'Transfers' },
              { href: REVERSALS_PATH, label: 'Reversals' },
              { href: OFFSETS_PATH, label: 'Loan offsets' },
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
