import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { PrintClearance } from '@/modules/lending/loans/components/loan-papers';
import {
  clearanceRows,
  isRunning,
  loanPath,
  roundedMoney,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { getClearance, getLoan } from '@/modules/lending/loans/loan-service';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { takeCashPath } from '@/modules/payments/receipts/receipt-rules';
import { readMembers } from '@/modules/members/data-requests/request-service';

const TITLE = 'What would clear it';
const EYEBROW = 'Loans · Loan';
export const metadata: Metadata = { title: TITLE };

/** The amount that closes a running loan today. It changes every day, and nothing is stored. */
export default async function ClearancePage({ params }: { params: Promise<{ loanId: string }> }) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) {
    return <RecordProblemPage eyebrow={EYEBROW} title={TITLE} problem={null} />;
  }
  const read = await load(getLoan(loanId));
  if (!read.ok) return <RecordProblemPage eyebrow={EYEBROW} title={TITLE} problem={read.problem} />;
  const loan = read.value;
  const header = <PageHeader eyebrow={EYEBROW} title={TITLE} description={loan.loanNumber} />;
  const back = (
    <Link component={NextLink} href={loanPath(loanId)}>
      Back to the loan
    </Link>
  );
  const problem = (content: ReactNode) => (
    <>
      {header}
      <PageStack>
        <Box>{back}</Box>
        <Paper>{content}</Paper>
      </PageStack>
    </>
  );
  if (!isRunning(loan)) {
    return problem(
      <EmptyState title="Nothing to clear" description="This loan is no longer running." />,
    );
  }
  const [clearance, members, branches] = await Promise.all([
    load(getClearance(loanId)),
    readMembers([loan.memberId], holder),
    resolveBranchNames([loan.branchId], selected.profile),
  ]);
  if (!clearance.ok) return problem(<ErrorState problem={clearance.problem} />);
  const { value } = clearance;
  const money = (amount: string) => roundedMoney(amount, value.currencyCode);
  return (
    <>
      {header}
      <PageStack>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
          {back}
          <PrintClearance
            clearance={value}
            heading={{
              organisationName: selected.context.organization.name,
              branchName: branches.get(loan.branchId) ?? `Branch ${shortId(loan.branchId)}`,
              loanNumber: loan.loanNumber,
              productName: loan.productName,
              memberNumber: members.get(loan.memberId)?.memberNumber ?? null,
            }}
          />
        </Box>
        <Alert severity="info">
          This is good for a payment taken on {formatBusinessDate(value.on, 'short')}. Interest is
          added every day, so look again on the day the member pays.
        </Alert>
        <SectionCard
          title={`${money(value.total)} clears this loan`}
          actions={
            operatesTills(holder) && (
              <Button
                component={NextLink}
                href={takeCashPath(loan.memberId, value.total, undefined, loanId)}
                variant="outlined"
                size="small"
              >
                Take cash for it
              </Button>
            )
          }
        >
          <DescriptionList
            columns={1}
            items={clearanceRows(value).map(({ label, amount }) => ({
              label,
              value: money(amount),
            }))}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
