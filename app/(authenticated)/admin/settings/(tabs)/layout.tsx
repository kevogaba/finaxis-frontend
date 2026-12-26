import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { SETTINGS_TABS } from '@/modules/administration/settings/settings-rules';
import { SWITCH_REQUESTS_PATH } from '@/modules/administration/settings/switch-requests/switch-request-rules';

/** The settings by subject, and the requests to turn a second-person check off. */
export default async function SettingsTabsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        description="Institution-wide operating defaults. Every change is recorded in the audit trail, with its reason."
      />
      {/* The nav hides this page without settings.view; a direct visit gets the inline state. */}
      {canTenantWide(holder, 'settings.view') ? (
        <>
          <RecordTabs
            label="Settings sections"
            tabs={[...SETTINGS_TABS, { href: SWITCH_REQUESTS_PATH, label: 'Requests' }]}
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
