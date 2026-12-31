import type { Metadata } from 'next';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { WithdrawalFacts } from '@/modules/deposits/withdrawals/components/withdrawal-facts';
import { WithdrawalForm } from '@/modules/deposits/withdrawals/components/withdrawal-form';
import { savingsPage } from '@/modules/deposits/withdrawals/savings-page';
import { signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'Take money out';
export const metadata: Metadata = { title: TITLE };

/** Takes money out of a savings account, or gives notice of a large withdrawal. */
export default async function TakeMoneyOutPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await savingsPage({
    params,
    title: TITLE,
    code: 'savings.withdraw',
    refusal: "Your role doesn't let you take money out at this branch.",
  });
  if (!read.ok) return read.page;
  const { account, outlook } = read;
  return read.page(
    <PageStack>
      <SectionCard title="What can be taken out">
        <WithdrawalFacts outlook={outlook} />
      </SectionCard>
      <SectionCard title="Withdrawal">
        <WithdrawalForm
          key={account.id}
          accountId={account.id}
          outlook={outlook}
          signers={await signersOf(account.memberId, outlook)}
          contextOrganisationId={read.contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
  );
}
