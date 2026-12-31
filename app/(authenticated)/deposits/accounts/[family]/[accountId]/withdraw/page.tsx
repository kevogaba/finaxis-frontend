import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { accountToChange } from '@/modules/deposits/accounts/account-to-change';
import { familyOfSlug } from '@/modules/deposits/families';
import { WithdrawalFacts } from '@/modules/deposits/withdrawals/components/withdrawal-facts';
import { WithdrawalForm } from '@/modules/deposits/withdrawals/components/withdrawal-form';
import {
  SelectBranchFirst,
  WithdrawalRefused,
} from '@/modules/deposits/withdrawals/components/withdrawal-refused';
import { withdrawsAt } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { getWithdrawalOutlook, signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'Take money out';
export const metadata: Metadata = { title: TITLE };

/** Takes money out of a savings account, or gives notice of a large withdrawal. */
export default async function TakeMoneyOutPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const { family, accountId } = await params;
  // Member deposits are paid back only when the member leaves.
  if (familyOfSlug(family) !== 'savings') notFound();
  const change = await accountToChange('savings', accountId, TITLE, {
    at: (holder, _family, { branchId }) => withdrawsAt(holder, null, branchId) !== 'none',
    refusal: "Your role doesn't let you take money out at this branch.",
  });
  if (!change.ok) return change.page;
  const { account } = change.read;
  const page = (body: ReactNode) => (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={TITLE}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      {body}
    </>
  );
  const selected = await getCurrentContextProfile(); // cached: accountToChange read it
  const branchId = selected.kind === 'resolved' ? (selected.context.branch?.id ?? null) : null;
  if (withdrawsAt(change.holder, branchId, account.branchId) === 'select-branch') {
    const branch = (await getBranchIndex()).get(account.branchId)?.name;
    return page(<SelectBranchFirst branch={branch ?? `Branch ${shortId(account.branchId)}`} />);
  }
  const read = await load(getWithdrawalOutlook(accountId));
  if (!read.ok) return page(<ErrorState problem={read.problem} />);
  const outlook = read.value;
  if (outlook.refusals.length > 0) return page(<WithdrawalRefused refusals={outlook.refusals} />);
  return page(
    <PageStack>
      <SectionCard title="What can be taken out">
        <WithdrawalFacts outlook={outlook} />
      </SectionCard>
      <SectionCard title="Withdrawal">
        <WithdrawalForm
          key={accountId}
          accountId={accountId}
          outlook={outlook}
          signers={await signersOf(account.memberId, outlook)}
          contextOrganisationId={change.contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
  );
}
