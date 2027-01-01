import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { RecordProblem } from '@/components/data-display/record-problem';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { DECISION_STATUSES, parseDecisionStatus } from '@/modules/lending/lending-decision';
import { PolicyTable } from '@/modules/lending/policies/components/policy-table';
import {
  NEW_POLICY_PATH,
  POLICIES_PATH,
  proposesPolicies,
  viewsPolicies,
} from '@/modules/lending/policies/policy-rules';
import { listPolicies } from '@/modules/lending/policies/policy-service';

export const metadata: Metadata = { title: 'Loan approval rules' };

interface PoliciesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Who decides on which loans: every version of every set of rules, a page at a time. */
export default async function PoliciesPage({ searchParams }: PoliciesPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Loans"
      title="Approval rules"
      description="Who decides on a loan, by its amount. Each product names the rules it follows."
      actions={
        proposesPolicies(holder) ? (
          <HeaderActions
            subject="approval rules"
            primary={{ id: 'new', label: 'New approval rules', href: NEW_POLICY_PATH }}
          />
        ) : undefined
      }
    />
  );
  const problem = (content: Parameters<typeof RecordProblem>[0]['problem']) => (
    <>
      {header}
      <RecordProblem subject="Approval rules" problem={content} />
    </>
  );
  if (!viewsPolicies(holder)) return problem(null);
  const status = parseDecisionStatus(params.get('status'));
  const [policies, timeZone] = await Promise.all([
    load(listPolicies({ ...parsePaging(params, 20), status })),
    getOrganisationTimeZone(),
  ]);
  if (!policies.ok) return problem(policies.problem);
  const { items, page } = policies.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(hrefWith(POLICIES_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'version' : 'versions'}`}
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: DECISION_STATUSES.map((value) => ({ value, label: humanizeEnum(value) })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length > 0 ? (
              <PolicyTable policies={items} />
            ) : (
              <EmptyState
                title="No approval rules"
                description={
                  status === undefined
                    ? 'A loan product needs approval rules before its own rules can be set.'
                    : 'No versions match this filter.'
                }
              />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
