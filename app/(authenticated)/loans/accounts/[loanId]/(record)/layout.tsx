import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { capturesAt } from '@/modules/lending/applications/application-rules';
import { changeLoanPath } from '@/modules/lending/changes/change-rules';
import { LoanChip } from '@/modules/lending/loans/components/loan-table';
import {
  changesPath,
  clearancePath,
  historyPath,
  isRunning,
  LOANS_PATH,
  loanPath,
  loanPayoutsPath,
  loanStatementPath,
  overdueNote,
  paymentsDuePath,
  viewsLoans,
} from '@/modules/lending/loans/loan-rules';
import { getLoan } from '@/modules/lending/loans/loan-service';
import { asksOffsetsAt, askOffsetPath } from '@/modules/lending/offsets/offset-rules';
import { asksWaiversAt, askWaiverPath, waiversPath } from '@/modules/lending/waivers/waiver-rules';

/** Never the loan's number or the member: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Loan' };

interface LoanLayoutProps {
  children: ReactNode;
  params: Promise<{ loanId: string }>;
}

/** One loan: what it is and its tabs. Each tab reads its own rows. */
export default async function LoanLayout({ children, params }: LoanLayoutProps) {
  const { loanId } = await params;
  if (!UUID_PATTERN.test(loanId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) {
    return <RecordProblemPage eyebrow="Loans" title="Loan" problem={null} />;
  }
  const read = await load(getLoan(loanId));
  if (!read.ok) {
    return (
      <RecordProblemPage
        eyebrow="Loans"
        title="Loan"
        problem={read.problem}
        description="You don't have access to this loan."
      />
    );
  }
  const loan = read.value;
  const branches = await resolveBranchNames([loan.branchId], selected.profile);
  const more = [
    ...(capturesAt(holder, loan.branchId)
      ? [{ id: 'change', label: 'Change this loan', href: changeLoanPath(loanId) }]
      : []),
    ...(asksWaiversAt(holder, loan.branchId)
      ? [{ id: 'waive', label: 'Ask for a waiver', href: askWaiverPath(loanId) }]
      : []),
    ...(asksOffsetsAt(holder, loan.branchId)
      ? [{ id: 'offset', label: 'Pay from deposits or shares', href: askOffsetPath(loanId) }]
      : []),
  ];
  return (
    <>
      <RecordHero
        back={{ href: LOANS_PATH, label: 'Back to loans' }}
        avatar={{ kind: 'icon', icon: <RequestQuoteOutlined /> }}
        eyebrow="Loans · Loan"
        title={loan.loanNumber}
        subtitle={[
          loan.productName,
          branches.get(loan.branchId) ?? `Branch ${shortId(loan.branchId)}`,
        ].join(' · ')}
        status={<LoanChip loan={loan} />}
        actions={
          <HeaderActions
            subject="this loan"
            primary={
              isRunning(loan)
                ? { id: 'clear', label: 'What would clear it', href: clearancePath(loanId) }
                : null
            }
            more={isRunning(loan) ? more : []}
            secondary={{ id: 'statement', label: 'Statement', href: loanStatementPath(loanId) }}
          />
        }
        note={overdueNote(loan)}
      />
      <RecordTabs
        label="Loan sections"
        tabs={[
          { href: loanPath(loanId), label: 'Overview' },
          { href: paymentsDuePath(loanId), label: 'Payments due' },
          { href: historyPath(loanId), label: 'History' },
          { href: loanPayoutsPath(loanId), label: 'Payouts' },
          { href: changesPath(loanId), label: 'Changes' },
          { href: waiversPath(loanId), label: 'Waivers' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
