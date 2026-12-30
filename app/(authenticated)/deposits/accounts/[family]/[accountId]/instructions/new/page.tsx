import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { accountToChange } from '@/modules/deposits/accounts/account-to-change';
import { familyOfSlug } from '@/modules/deposits/families';
import { InstructionForm } from '@/modules/deposits/instructions/components/instruction-form';
import {
  hasInstructions,
  instructionTargets,
} from '@/modules/deposits/instructions/instruction-rules';
import { isTerm } from '@/modules/deposits/products/deposit-product-rules';
import { accountLabel } from '@/modules/deposits/transfers/transfer-rules';
import { memberAccounts } from '@/modules/deposits/transfers/transfer-service';
import { getWithdrawalOutlook, signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'New standing instruction';
export const metadata: Metadata = { title: TITLE };

/** Records what a member wants moved from their savings on set days. */
export default async function NewInstructionPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const { family, accountId } = await params;
  if (familyOfSlug(family) !== 'savings') notFound();
  const change = await accountToChange('savings', accountId, TITLE, {
    at: (holder, _family, account) =>
      !hasInstructions(account) || instructionTargets(holder, account).length > 0,
    refusal: "Your role doesn't let you record standing instructions at this branch.",
  });
  if (!change.ok) return change.page;
  const { account } = change.read;
  if (!hasInstructions(account)) notFound();
  const [found, outlook] = await Promise.all([
    load(memberAccounts(account.memberId, change.holder)),
    load(getWithdrawalOutlook(accountId)),
  ]);
  const accounts = (found.ok ? [...found.value.savings, ...found.value.bosa] : []).filter(
    ({ id, status, productType, currencyCode }) =>
      id !== account.id &&
      status !== 'CLOSED' &&
      !isTerm(productType) &&
      currencyCode === account.currencyCode,
  );
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={TITLE}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      {!found.ok ? (
        <ErrorState problem={found.problem} />
      ) : outlook.ok ? (
        <PageStack>
          {found.value.more && (
            <Alert severity="info" role="note">
              Not all of the member’s accounts could be listed here.
            </Alert>
          )}
          <InstructionForm
            key={account.id}
            accountId={account.id}
            limits={{
              currencyCode: account.currencyCode,
              requiredSignatories: outlook.value.requiredSignatories,
              // The business date, which a reader who may not view it still gets from the outlook.
              today: fromWireDate(outlook.value.asOf),
            }}
            targets={instructionTargets(change.holder, account)}
            accounts={accounts.map((each) => ({ id: each.id, label: accountLabel(each) }))}
            signers={await signersOf(account.memberId, outlook.value)}
            contextOrganisationId={change.contextOrganisationId}
          />
        </PageStack>
      ) : (
        <ErrorState problem={outlook.problem} />
      )}
    </>
  );
}
