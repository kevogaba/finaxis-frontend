import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { BusinessCalendarProposeForm } from '@/modules/administration/business-calendar/components/business-calendar-propose-form';
import {
  holdsProposeAtBranch,
  proposalScope,
} from '@/modules/administration/business-calendar/business-calendar-rules';
import { PROPOSE_CODE } from '@/modules/administration/business-calendar/business-calendar-decision-rules';

export const metadata: Metadata = { title: 'New business calendar closure' };

export default async function NewClosurePage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Administration"
      title="New business calendar closure"
      description="Close your institution or one of its branches on a day. A second person decides it before it takes effect."
    />
  );
  const withHeader = (content: ReactNode) => (
    <>
      {header}
      <Paper>{content}</Paper>
    </>
  );

  // The nav hides this page without the code; a direct visit gets the inline state, with no read.
  if (!canAnywhere(holder, PROPOSE_CODE)) {
    return withHeader(<ForbiddenState />);
  }

  // Branch names come from the index (branch.view); without it a branch is named by its short id.
  const [index, businessDate] = await Promise.all([
    getBranchIndexResult(),
    load(getBusinessDate()),
  ]);
  const scope = proposalScope(holder, index.entries, index.capped);
  // At All branches the platform's route refuses a branch proposal (only the selected branch's own
  // grants pass its route check), so the caller is told to select the branch first.
  if (!scope.whole && !resolved?.context.branch && holdsProposeAtBranch(holder)) {
    return withHeader(
      <EmptyState
        title="Select a branch first"
        description="You can propose a closure only for a branch you hold the grant at. Choose that branch in the context switcher, then propose it."
      />,
    );
  }
  if (!scope.whole && scope.branches.length === 0) {
    return withHeader(
      <EmptyState
        title="No closure can be proposed"
        description="You can propose a closure only for a branch you can propose at, or for the whole institution."
      />,
    );
  }

  return withHeader(
    <BusinessCalendarProposeForm
      scope={scope}
      businessDate={businessDate.ok ? businessDate.value.date : null}
      contextOrganisationId={resolved?.context.organization.id}
    />,
  );
}
