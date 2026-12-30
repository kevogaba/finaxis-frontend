import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { accountToChange } from '@/modules/deposits/accounts/account-to-change';
import { MonthlyAmountForm } from '@/modules/deposits/accounts/components/monthly-amount-form';
import { familyOfSlug } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { readBylaws } from '@/modules/shares/accounts/share-account-service';

const TITLE = 'Change the monthly amount';
export const metadata: Metadata = { title: TITLE };

/** A new monthly amount, from this month or a later one. */
export default async function NewMonthlyAmountPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const { family, accountId } = await params;
  // Nobody agrees to a monthly amount of savings.
  if (familyOfSlug(family) !== 'bosa') notFound();
  const change = await accountToChange('bosa', accountId, TITLE);
  if (!change.ok) return change.page;
  const { account } = change.read;
  const [today, bylaws] = await Promise.all([
    depositsToday(change.holder),
    readBylaws(change.holder),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={TITLE}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      <SectionCard
        title="What the member agreed to"
        description="Earlier amounts stay on record. What was owed before the new month doesn’t change."
      >
        <MonthlyAmountForm
          key={accountId}
          accountId={accountId}
          currencyCode={account.currencyCode}
          today={today}
          least={bylaws?.minimumMonthlyDeposit ?? null}
          contextOrganisationId={change.contextOrganisationId}
        />
      </SectionCard>
    </>
  );
}
