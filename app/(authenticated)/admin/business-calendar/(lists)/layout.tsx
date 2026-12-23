import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { PageHeader } from '@/components/shell/page-header';
import { TabContent } from '@/components/data-display/tab-content';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { PROPOSE_CODE } from '@/modules/administration/business-calendar/business-calendar-decision-rules';
import {
  CALENDAR_VIEW,
  holdsProposeAtBranch,
  proposalScope,
} from '@/modules/administration/business-calendar/business-calendar-rules';

const PATH = '/admin/business-calendar';

/** The calendar's shell: the page's only h1 and its two lists as link tabs, each its own route. */
export default async function BusinessCalendarLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const views = canAnywhere(holder, CALENDAR_VIEW);

  let canPropose = false;
  if (views && canAnywhere(holder, PROPOSE_CODE)) {
    const index = await getBranchIndexResult(); // cached: the closures list reads it too
    const scope = proposalScope(holder, index.entries, index.capped);
    // A branch-scoped proposer at All branches still sees the button: its form says to select a
    // branch.
    canPropose =
      scope.whole ||
      scope.branches.length > 0 ||
      (!resolved?.context.branch && holdsProposeAtBranch(holder));
  }

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Business calendar"
        description="The public holidays of your market, and the closures of your institution and its branches. A second person decides each closure."
        actions={
          canPropose ? (
            <SectionHeaderActions
              subject="Business calendar"
              tabs={[
                {
                  path: PATH,
                  primary: { id: 'new', label: 'New closure', href: `${PATH}/closures/new` },
                },
              ]}
            />
          ) : undefined
        }
      />
      {views && (
        <RecordTabs
          label="Business calendar lists"
          tabs={[
            { href: PATH, label: 'Closures' },
            { href: `${PATH}/holidays`, label: 'Holidays' },
          ]}
        />
      )}
      <TabContent>{children}</TabContent>
    </>
  );
}
