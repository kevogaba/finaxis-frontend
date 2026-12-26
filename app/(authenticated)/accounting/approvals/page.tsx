import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import type { BackendProfile } from '@/auth/context.types';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import type { PendingApproval } from '@/modules/accounting/approvals/approvals-contract';
import {
  APPROVALS_PATH,
  parseApprovalsQuery,
} from '@/modules/accounting/approvals/approvals-query';
import {
  APPROVAL_KINDS,
  approvableKinds,
  approvalBranchHint,
} from '@/modules/accounting/approvals/approvals-rules';
import { listPendingApprovals } from '@/modules/accounting/approvals/approvals-service';
import { ApprovalsTable } from '@/modules/accounting/approvals/components/approvals-table';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';

export const metadata: Metadata = { title: 'Approvals' };

interface ApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The accounting approvals area (`/accounting/approvals`): every kind of record waiting for the
 * reader's decision in one list, the oldest first, each opening the record it is decided on. The
 * layout has already gated the workspace.
 */
export default async function AccountingApprovalsPage({ searchParams }: ApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const kinds = approvableKinds(permissionHolder(profile));
  const header = (
    <PageHeader
      eyebrow={accountingWorkspace.name}
      title="Approvals"
      description="What is waiting for your decision, the oldest first. What you asked for yourself is left out: someone else decides it."
    />
  );
  if (profile === undefined || kinds.length === 0) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const query = parseApprovalsQuery(params, kinds);
  const [approvals, timeZone] = await Promise.all([
    load(listPendingApprovals(query)),
    getOrganisationTimeZone(),
  ]);
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(hrefWith(APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = approvals.ok ? approvals.value.items : [];
  const total = approvals.ok ? approvals.value.page.totalItems : 0;
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={approvals.ok ? `${total} waiting` : ''}
            fields={
              kinds.length === 1
                ? []
                : [
                    {
                      kind: 'select',
                      name: 'type',
                      label: 'Kind',
                      allLabel: 'Every kind',
                      options: kinds.map((id) => ({ value: id, label: APPROVAL_KINDS[id].label })),
                    },
                  ]
            }
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!approvals.ok ? (
              <ErrorState problem={approvals.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="Nothing is waiting"
                description={
                  query.kind === null
                    ? 'No record is waiting for your decision.'
                    : 'No record of this kind is waiting for your decision.'
                }
              />
            ) : (
              <ApprovalsTable
                approvals={items}
                hints={await branchHints(items, profile)}
                timeZone={timeZone}
              />
            )}
            {approvals.ok && <TablePaginationBar page={approvals.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}

/** Which journals need another branch selected first (R4), by record id. */
async function branchHints(
  approvals: readonly PendingApproval[],
  profile: BackendProfile,
): Promise<Map<string, string>> {
  const named = approvals.flatMap(({ recordId, branchId }) =>
    branchId === null ? [] : [{ recordId, branchId }],
  );
  const names = await resolveBranchNames(
    named.map(({ branchId }) => branchId),
    profile,
  );
  const selected = profile.selected_branch?.id ?? null;
  return new Map(
    named.flatMap(({ recordId, branchId }) => {
      const name = names.get(branchId) ?? `Branch ${shortId(branchId)}`;
      const hint = approvalBranchHint(branchId, selected, name);
      return hint === undefined ? [] : [[recordId, hint] as const];
    }),
  );
}
