import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { withAppliedBranch } from '@/lib/api/branch-options';
import { load } from '@/lib/api/load';
import { getBranchIndexResult, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { parsePaymentApprovalQuery } from '@/modules/payments/approvals/approval-query';
import {
  decidableBranches,
  decidableKinds,
  PAYMENT_APPROVAL_KINDS,
  PAYMENT_APPROVALS_PATH,
} from '@/modules/payments/approvals/approval-rules';
import { listPaymentApprovals } from '@/modules/payments/approvals/approval-service';
import { PaymentApprovalTable } from '@/modules/payments/approvals/components/payment-approval-table';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Approvals' };

interface PaymentApprovalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const ids = (values: readonly (string | null)[]) => values.filter((id) => id !== null);

/** Everything in Payments that waits for the reader's decision, each on the page it is decided on. */
export default async function PaymentApprovalsPage({ searchParams }: PaymentApprovalsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const kinds = decidableKinds(holder);
  if (kinds.length === 0) {
    return <PaymentsProblem section="Approvals" title="Approvals" problem={null} />;
  }
  const query = parsePaymentApprovalQuery(params, kinds);
  const [approvals, branches, timeZone] = await Promise.all([
    load(listPaymentApprovals(query)),
    getBranchIndexResult(),
    getOrganisationTimeZone(),
  ]);
  if (approvals.ok) {
    const page = lastPageIfPastEnd(approvals.value.page);
    if (page !== null) {
      redirect(
        hrefWith(PAYMENT_APPROVALS_PATH, params, { page: page === 0 ? null : String(page) }),
      );
    }
  }
  const items = approvals.ok ? approvals.value.items : [];
  const [members, employers, person] = await Promise.all([
    readMembers(ids(items.map(({ memberId }) => memberId)), holder),
    employerNames(ids(items.map(({ employerId }) => employerId)), holder),
    readPeople(
      items.map(({ requestedBy }) => requestedBy),
      profile,
    ),
  ]);
  const branchLabel = (id: string) => branches.entries.get(id)?.name ?? `Branch ${shortId(id)}`;
  const where = decidableBranches(holder);
  const branchOptions = withAppliedBranch(
    (where === 'all' ? [...branches.entries.keys()] : where)
      .map((value) => ({ value, label: branchLabel(value) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    query.branchId ?? null,
  );
  const notes = [
    query.own &&
      'A colleague decides what you asked for, unless your institution turned the second person off for it.',
    where !== 'all' && 'Only what is of the branches where you may decide is listed.',
    branches.capped && 'Only the first 500 branches are listed in the Branch filter.',
  ].filter((note): note is string => typeof note === 'string');
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'type',
      label: 'What',
      allLabel: 'Everything I can decide',
      options: kinds.map((id) => ({ value: id, label: PAYMENT_APPROVAL_KINDS[id].label })),
    },
    {
      kind: 'select',
      name: 'branch_id',
      label: 'Branch',
      allLabel: where === 'all' ? 'All branches' : 'All your branches',
      options: branchOptions,
    },
    {
      kind: 'select',
      name: 'own',
      label: 'Asked by',
      allLabel: 'Other people',
      options: [{ value: 'true', label: 'Me' }],
    },
  ];
  const filtered = query.kind !== undefined || query.branchId !== undefined;
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Approvals"
        description="Everything in Payments that waits for a second person. Cash above a teller’s limit is first, because somebody may be at the counter. Then the oldest."
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={approvals.ok ? `${String(approvals.value.page.totalItems)} waiting` : ''}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {notes.length > 0 && (
              <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
                {notes.map((note) => (
                  <Alert key={note} severity="info" role="note">
                    {note}
                  </Alert>
                ))}
              </Box>
            )}
            {!approvals.ok ? (
              <ErrorState problem={approvals.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="Nothing is waiting"
                description={
                  filtered
                    ? 'Nothing that matches these filters is waiting.'
                    : query.own
                      ? 'Nothing you asked for is waiting.'
                      : 'Nobody is waiting for your decision.'
                }
              />
            ) : (
              <PaymentApprovalTable
                approvals={items}
                members={members}
                employers={employers}
                branchLabel={branchLabel}
                person={person}
                timeZone={timeZone}
                now={new Date()}
              />
            )}
            {approvals.ok && <TablePaginationBar page={approvals.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
