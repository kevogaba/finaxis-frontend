import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { PageHeader } from '@/components/shell/page-header';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { QUEUE_DESCRIPTION } from '@/modules/administration/approvals/approval-copy';
import { actionableUserApprovals } from '@/modules/administration/approvals/approval-notifications';
import {
  approvalQueueTabs,
  canSeeBranchActivations,
  canSeeUserApprovals,
} from '@/modules/administration/approvals/approval-rules';
import {
  countBranchActivations,
  countUserApprovals,
} from '@/modules/administration/approvals/approval-service';

/** The queue's shell (Ruling 2): the page's only h1 and the tabs the holder can see, as link tabs
 * (each tab is its own route, so its paging lives in its own URL). The detail pages live outside
 * this group, with their own hero. */
export default async function ApprovalQueueLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder =
    selected.kind === 'resolved' ? permissionHolder(selected.profile) : { permissions: [] };
  const users = canSeeUserApprovals(holder);
  const branches = canSeeBranchActivations(holder);
  // Spec §10.6's tab counts are the totals the tabs' own lists show (their `size=1` reads, cached
  // per request), the caller's own requests included: the bell counts only what the caller can
  // decide (`bellUserApprovals`, the platform's count route), so it can read lower.
  // load() redirects on a lost session or a stale context; any other failure leaves the label
  // without a number (the tab's own list says when it can't load).
  const [userCounts, branchCount] = await Promise.all([
    users ? load(countUserApprovals()) : null,
    branches ? load(countBranchActivations()) : null,
  ]);
  const tabs = approvalQueueTabs(holder, {
    users: userCounts?.ok ? actionableUserApprovals(userCounts.value) : null,
    branches: branchCount?.ok ? branchCount.value : null,
  });
  return (
    <>
      <PageHeader eyebrow="Administration" title="Approval queue" description={QUEUE_DESCRIPTION} />
      {tabs.length > 0 && <RecordTabs label="Approval queue sections" tabs={tabs} />}
      <TabContent>{children}</TabContent>
    </>
  );
}
