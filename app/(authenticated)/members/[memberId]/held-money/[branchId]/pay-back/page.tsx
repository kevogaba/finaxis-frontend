import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { MemberFormPage } from '@/modules/members/record/components/member-form-page';
import { getHeldMoney } from '@/modules/payments/held/held-service';
import { viewsReceipts } from '@/modules/payments/payments-permissions';
import { PayBackForm } from '@/modules/payments/payouts/components/pay-back-form';
import { paysHeldMoneyBack } from '@/modules/payments/payouts/payout-rules';
import { formatCash } from '@/modules/payments/tills/till-rules';

const TITLE = 'Pay back money held';
export const metadata: Metadata = { title: TITLE };

/** What one branch holds for a member, paid back to them as a payout. */
export default async function PayBackPage({
  params,
}: {
  params: Promise<{ memberId: string; branchId: string }>;
}) {
  const { memberId, branchId } = await params;
  if (!UUID_PATTERN.test(branchId)) notFound();
  return (
    <MemberFormPage
      memberId={memberId}
      title={TITLE}
      section="What is paid back"
      blocked={(_member, profile) => {
        const holder = permissionHolder(profile);
        return viewsReceipts(holder) && paysHeldMoneyBack(holder, branchId) ? null : (
          <ForbiddenState
            title="This money can't be paid back here"
            description="It is paid back by a person who may prepare payouts at the branch that holds it."
          />
        );
      }}
    >
      {async ({ contextOrganisationId }) => {
        const [held, branches] = await Promise.all([
          load(getHeldMoney(memberId)),
          getBranchIndex(),
        ]);
        if (!held.ok) return <ErrorState problem={held.problem} />;
        const amount = held.value.branches.find((one) => one.branchId === branchId)?.amount;
        if (amount === undefined) {
          return (
            <EmptyState
              title="Nothing is held here"
              description="This branch holds no money for the member now."
            />
          );
        }
        const { currencyCode } = held.value;
        return (
          <PageStack>
            <Alert severity="info" role="note">
              {branches.get(branchId)?.name ?? `Branch ${shortId(branchId)}`} holds{' '}
              {formatCash(amount, currencyCode)} for this member. A second person approves the
              payout before the member is paid.
            </Alert>
            <PayBackForm
              memberId={memberId}
              branchId={branchId}
              held={amount}
              currencyCode={currencyCode}
              contextOrganisationId={contextOrganisationId}
            />
          </PageStack>
        );
      }}
    </MemberFormPage>
  );
}
