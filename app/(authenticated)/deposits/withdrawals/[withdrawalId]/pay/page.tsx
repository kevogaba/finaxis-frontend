import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { compareAmounts } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { PayNoticeForm } from '@/modules/deposits/withdrawals/components/pay-notice-form';
import { WithdrawalFacts } from '@/modules/deposits/withdrawals/components/withdrawal-facts';
import {
  SelectBranchFirst,
  WithdrawalRefused,
} from '@/modules/deposits/withdrawals/components/withdrawal-refused';
import { noticeIsOver, withdrawsAt } from '@/modules/deposits/withdrawals/withdrawal-rules';
import {
  getWithdrawal,
  getWithdrawalOutlook,
  signersOf,
} from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'Pay the withdrawal';
const EYEBROW = 'Deposits and savings · Withdrawal';
export const metadata: Metadata = { title: TITLE };

/** Pays a withdrawal the member announced, once its days of notice are over. */
export default async function PayNoticePage({
  params,
}: {
  params: Promise<{ withdrawalId: string }>;
}) {
  const { withdrawalId } = await params;
  if (!UUID_PATTERN.test(withdrawalId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = await load(getWithdrawal(withdrawalId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={read.problem} />;
  }
  const notice = read.value;
  const amount = formatMoney(notice.amount, notice.currencyCode);
  const page = (body: ReactNode) => (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description={`${amount} from ${notice.accountNumber}`}
      />
      {body}
    </>
  );
  const say = (title: string, description: string) =>
    page(
      <Paper>
        <EmptyState title={title} description={description} />
      </Paper>,
    );
  const place = withdrawsAt(holder, selected.context.branch?.id ?? null, notice.branchId);
  if (place === 'none') {
    return (
      <DepositProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you take money out at this branch."
      />
    );
  }
  if (notice.status !== 'NOTICE') {
    return say('Nothing to pay', 'This notice was already paid or taken back.');
  }
  if (place === 'select-branch') {
    const branch = (await getBranchIndex()).get(notice.branchId)?.name;
    return page(<SelectBranchFirst branch={branch ?? `Branch ${shortId(notice.branchId)}`} />);
  }
  const now = await load(getWithdrawalOutlook(notice.accountId));
  if (!now.ok) return page(<ErrorState problem={now.problem} />);
  const outlook = now.value;
  // The platform's own business date: who may not read it would get the calendar's here.
  if (!noticeIsOver(notice, fromWireDate(outlook.asOf))) {
    return say(
      'The days of notice are not over',
      notice.availableOn === null
        ? 'Come back when they are.'
        : `It can be paid from ${formatBusinessDate(notice.availableOn, 'short')}.`,
    );
  }
  if (outlook.refusals.length > 0) return page(<WithdrawalRefused refusals={outlook.refusals} />);
  if (compareAmounts(notice.amount, outlook.maximum) > 0) {
    return say(
      'The account doesn’t have enough',
      `Only ${formatMoney(outlook.maximum, outlook.currencyCode)} can be taken out now. The member can pay money in first, or take the notice back.`,
    );
  }
  return page(
    <PageStack>
      <SectionCard title="What can be taken out">
        <WithdrawalFacts outlook={outlook} />
      </SectionCard>
      <SectionCard title="Payment">
        <PayNoticeForm
          key={withdrawalId}
          withdrawalId={withdrawalId}
          signers={await signersOf(notice.memberId, outlook)}
          required={outlook.requiredSignatories}
          contextOrganisationId={selected.context.organization.id}
        />
      </SectionCard>
    </PageStack>,
  );
}
