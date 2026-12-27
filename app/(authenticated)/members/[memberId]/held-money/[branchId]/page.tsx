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
import { UseHeldForm } from '@/modules/payments/held/components/use-held-form';
import { usesHeldMoney } from '@/modules/payments/held/held-rules';
import { getHeldMoney } from '@/modules/payments/held/held-service';
import {
  branchesPaid,
  explainObligations,
  obligationRows,
  reachesBranches,
} from '@/modules/payments/receipts/receipt-rules';
import { getObligations } from '@/modules/payments/receipts/receipt-service';
import { formatCash } from '@/modules/payments/tills/till-rules';

const TITLE = 'Pay with money held';
export const metadata: Metadata = { title: TITLE };

/** What a member owes, paid with what one branch holds for them. */
export default async function UseHeldMoneyPage({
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
      section="What it pays"
      blocked={({ status }, profile) =>
        usesHeldMoney(permissionHolder(profile), status, branchId) ? null : (
          <ForbiddenState
            title="This money can't be used here"
            description="It is used for somebody who hasn't left the institution, by a person who may record money at the branch that holds it."
          />
        )
      }
    >
      {async ({ holder, contextOrganisationId }) => {
        const held = await load(getHeldMoney(memberId));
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
        const [read, branches] = await Promise.all([
          load(getObligations(memberId, amount)),
          getBranchIndex(),
        ]);
        if (!read.ok) return <ErrorState problem={explainObligations(read.problem)} />;
        const total = formatCash(amount, held.value.currencyCode);
        const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
        if (read.value.obligations.length === 0) {
          return (
            <EmptyState
              title="There is nothing to pay"
              description={`${total} stays held for the member.`}
            />
          );
        }
        return (
          <PageStack>
            {!reachesBranches(holder, branchId, branchesPaid(read.value)) && (
              <Alert severity="warning">
                Part of this goes to another branch, and your role doesn’t let you pass money on to
                it. Change the split, or ask a colleague who may.
              </Alert>
            )}
            <Alert severity="info" role="note">
              {branchLabel(branchId)} holds {total} for this member. Whatever pays nothing stays
              held.
            </Alert>
            <UseHeldForm
              memberId={memberId}
              branchId={branchId}
              held={amount}
              read={read.value}
              rows={obligationRows(read.value, branchId, branchLabel)}
              contextOrganisationId={contextOrganisationId}
            />
          </PageStack>
        );
      }}
    </MemberFormPage>
  );
}
