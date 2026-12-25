import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { APPLICATIONS_PATH, captureAccess } from '@/modules/members/applications/application-rules';
import { STAGE_TABS } from '@/modules/members/applications/stages';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';

/** The applications, a tab for each stage. */
export default async function ApplicationsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Applications"
        description="Everyone who applied to join the society, by what their application waits for."
        actions={
          captureAccess(holder) === 'open' ? (
            <HeaderActions
              subject="applications"
              primary={{
                id: 'start',
                label: 'Start application',
                href: `${APPLICATIONS_PATH}/new`,
              }}
            />
          ) : undefined
        }
      />
      {canAnywhere(holder, MEMBER_VIEW) ? (
        <>
          <RecordTabs label="Stages of an application" tabs={STAGE_TABS} />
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
