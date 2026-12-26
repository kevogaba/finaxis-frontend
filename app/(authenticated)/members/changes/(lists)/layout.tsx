import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { CHANGES_PATH } from '@/modules/members/changes/change-query';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { STATUS_QUEUE_PATH } from '@/modules/members/status/status-query';

/** What somebody asked to change about a member: what is recorded, or their status. */
export default async function MemberChangesLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Changes"
        description="What somebody asked to change about a member. Somebody else decides."
      />
      {canAnywhere(holder, MEMBER_VIEW) ? (
        <>
          <RecordTabs
            label="Kinds of change"
            tabs={[
              { href: CHANGES_PATH, label: 'Record changes' },
              { href: STATUS_QUEUE_PATH, label: 'Status changes' },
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
