import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import type { ToolbarField } from '@/components/data-display/list-toolbar';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith } from '@/lib/api/query-string';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { LoanList, selectField } from '../loans/components/loan-list';
import { BRANCHES_CAPPED_NOTE, LOAN_VIEW, viewsLoans } from '../loans/loan-rules';
import type { ApplicationQuery } from './application-query';
import { listApplications, openStages } from './application-service';
import { ApplicationTable } from './components/application-table';

interface ApplicationListProps {
  path: string;
  params: URLSearchParams;
  query: ApplicationQuery;
  /** The filters before the one of branches. */
  fields?: ToolbarField[];
  /** Without it the list is of every branch the reader may act in. */
  byBranch?: boolean;
  empty: { title: string; description: string };
}

/** One of the three lists of applications. Server Component. */
export async function ApplicationList({
  path,
  params,
  query,
  fields = [],
  byBranch = true,
  empty,
}: ApplicationListProps) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsLoans(holder)) return null; // the layout says why
  const [applications, branches, today] = await Promise.all([
    load(listApplications(query)),
    byBranch ? getBranchIndexResult() : null,
    depositsToday(holder),
  ]);
  const lastPage = applications.ok ? lastPageIfPastEnd(applications.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(path, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const items = applications.ok ? applications.value.items : [];
  const [members, stages] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    openStages(items),
  ]);
  const scoped = !canTenantWide(holder, LOAN_VIEW);
  return (
    <LoanList
      loans={applications}
      noun="application"
      fields={[
        ...fields,
        ...(branches
          ? selectField(
              'branch_id',
              'Branch',
              scoped ? 'All your branches' : 'All branches',
              withAppliedBranch(
                viewableBranchOptions(holder, LOAN_VIEW, branches.entries),
                query.branchId ?? null,
              ),
            )
          : []),
      ]}
      notes={[
        scoped && byBranch && 'Only the applications of your own branches are listed.',
        branches?.capped && BRANCHES_CAPPED_NOTE,
      ]}
      ofBranch={query.branchId !== undefined}
      empty={empty}
    >
      <ApplicationTable applications={items} members={members} stages={stages} today={today} />
    </LoanList>
  );
}
