import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { accountToChange } from '@/modules/deposits/accounts/account-to-change';
import { SavingsDetailsForm } from '@/modules/deposits/accounts/components/savings-details-form';
import { familyOfSlug } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';

const TITLE = 'Change the account’s details';
export const metadata: Metadata = { title: TITLE };

/** What is stated about a savings account: its name, and the child or the goal it is for. */
export default async function SavingsDetailsPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const { family, accountId } = await params;
  // Member deposits have no details of their own.
  if (familyOfSlug(family) !== 'savings') notFound();
  const change = await accountToChange('savings', accountId, TITLE);
  if (!change.ok) return change.page;
  const {
    read: { account, child },
    holder,
    contextOrganisationId,
  } = change;
  if (account.savings === null) notFound();
  const { name, target } = account.savings;
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={TITLE}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      <SectionCard title="Details">
        <SavingsDetailsForm
          key={accountId}
          accountId={accountId}
          type={account.productType}
          currencyCode={account.currencyCode}
          today={await depositsToday(holder)}
          stated={{
            name: name ?? '',
            childName: child?.name ?? '',
            childBornOn: child ? fromWireDate(child.bornOn) : '',
            targetAmount: target?.amount ?? '',
            targetOn: target ? fromWireDate(target.on) : '',
          }}
          contextOrganisationId={contextOrganisationId}
        />
      </SectionCard>
    </>
  );
}
