import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { KpiTile } from '@/components/data-display/kpi-tile';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblem } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { viewableBranchOptions, withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { LateLoanTable } from '@/modules/lending/loans/components/late-loan-table';
import { LoanList, selectField } from '@/modules/lending/loans/components/loan-list';
import {
  asLoanQuery,
  BANDS,
  bandTotal,
  LATE_BANDS,
  LATE_LOANS_PATH,
  parseLateLoanQuery,
} from '@/modules/lending/loans/late-loans';
import {
  BRANCHES_CAPPED_NOTE,
  LOAN_VIEW,
  SCOPED_LOANS_NOTE,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { getArrearsSummary, listLoans } from '@/modules/lending/loans/loan-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Late loans' };

interface LateLoansPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The loans with a payment that is late, added up by how late they are. */
export default async function LateLoansPage({ searchParams }: LateLoansPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseLateLoanQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Loans"
      title="Late loans"
      description="Running loans with a payment that was not made in time. Members are reminded three days before a payment, and once a month while they are late."
    />
  );
  if (!viewsLoans(holder)) {
    return (
      <>
        {header}
        <RecordProblem subject="Loans" problem={null} />
      </>
    );
  }
  const [totals, loans, branches] = await Promise.all([
    load(getArrearsSummary(query.branchId)),
    load(listLoans(asLoanQuery(query))),
    getBranchIndexResult(),
  ]);
  const lastPage = loans.ok ? lastPageIfPastEnd(loans.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(LATE_LOANS_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const items = loans.ok ? loans.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const scoped = !canTenantWide(holder, LOAN_VIEW);
  const narrowed = query.band !== undefined || query.branchId !== undefined;
  return (
    <>
      {header}
      <PageStack>
        <Box
          component="section"
          aria-label="Late loans by how late they are"
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' },
          }}
        >
          {LATE_BANDS.map((band) => {
            const { label, param, tone } = BANDS[band];
            const total = totals.ok ? bandTotal(totals.value, band) : null;
            return (
              <KpiTile
                key={band}
                id={`late-${param}`}
                label={label}
                value={total?.loans ?? null}
                reference={totals.ok ? null : totals.problem.requestId}
                caption={total?.caption ?? 'Loans this late'}
                icon={<EventBusyOutlined fontSize="small" />}
                tone={total !== null && total.loans > 0 ? tone : 'default'}
                link={
                  total !== null && total.loans > 0
                    ? {
                        href: hrefWith(LATE_LOANS_PATH, params, { how_late: param, page: null }),
                        label: `Show ${label.toLowerCase()}`,
                      }
                    : undefined
                }
              />
            );
          })}
        </Box>
        <LoanList
          loans={loans}
          noun="late loan"
          fields={[
            ...selectField(
              'branch_id',
              'Branch',
              scoped ? 'All your branches' : 'All branches',
              withAppliedBranch(
                viewableBranchOptions(holder, LOAN_VIEW, branches.entries),
                query.branchId ?? null,
              ),
            ),
            ...selectField(
              'how_late',
              'How late',
              'All',
              LATE_BANDS.map((band) => ({ value: BANDS[band].param, label: BANDS[band].label })),
            ),
          ]}
          notes={[scoped && SCOPED_LOANS_NOTE, branches.capped && BRANCHES_CAPPED_NOTE]}
          ofBranch={query.branchId !== undefined}
          empty={{
            title: 'No late loans',
            description: narrowed
              ? 'No late loans match these filters.'
              : 'Every payment that was due has been made.',
          }}
        >
          <LateLoanTable loans={items} members={members} />
        </LoanList>
      </PageStack>
    </>
  );
}
