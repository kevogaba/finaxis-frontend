import type { Metadata } from 'next';
import { withViews } from '@/auth/permission-views';
import { canAnywhere } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { OwedTable } from '@/modules/deposits/transfers/components/owed-table';
import { PayOwedForm } from '@/modules/deposits/transfers/components/pay-owed-form';
import {
  accountLabel,
  mostToMove,
  movingRefusals,
  OWED,
} from '@/modules/deposits/transfers/transfer-rules';
import { savingsPage } from '@/modules/deposits/withdrawals/savings-page';
import { TRANSFER } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { obligationRows } from '@/modules/payments/receipts/receipt-rules';
import { getObligations } from '@/modules/payments/receipts/receipt-service';

const TITLE = 'Pay what the member owes';
export const metadata: Metadata = { title: TITLE };

/** Pays fees, loans or shares with a member's savings. */
export default async function PayOwedPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await savingsPage({
    params,
    title: TITLE,
    code: TRANSFER,
    refusal: "Your role doesn't let you pay from savings at this branch.",
    blockedBy: movingRefusals,
  });
  if (!read.ok) return read.page;
  const { account, outlook, holder } = read;
  // What a member owes is read with the permission to record receipts. Without it the form still works.
  const owed = withViews(['receipt.record']).every((code) => canAnywhere(holder, code))
    ? await load(getObligations(account.memberId))
    : null;
  const payable = owed?.ok
    ? {
        ...owed.value,
        obligations: owed.value.obligations.filter(({ type }) => type !== 'DEPOSIT'),
      }
    : null;
  const branches = payable ? await getBranchIndex() : new Map<string, { name: string }>();
  const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  const kinds = OWED.filter(
    (kind) => payable === null || payable.obligations.some(({ type }) => type === kind),
  );
  return read.page(
    <PageStack>
      <SectionCard
        title="What they owe"
        description={
          payable?.obligations.length
            ? 'What is expected later this month can be paid now too.'
            : undefined
        }
      >
        {owed?.ok === false ? (
          <ErrorState problem={owed.problem} />
        ) : payable === null ? (
          <EmptyState
            title="You can’t see what the member owes"
            description="That needs the permission to record receipts. A payment of more than they owe is refused, and nothing is taken."
          />
        ) : payable.obligations.length === 0 ? (
          <EmptyState
            title="The member owes nothing"
            description="There is nothing their savings could pay now."
          />
        ) : (
          <OwedTable
            rows={obligationRows(payable, account.branchId, branchLabel)}
            currencyCode={payable.currencyCode}
          />
        )}
      </SectionCard>
      {kinds.length > 0 && (
        <SectionCard title="Payment">
          <PayOwedForm
            key={account.id}
            accountId={account.id}
            accountLabel={accountLabel(account)}
            currencyCode={account.currencyCode}
            most={mostToMove(outlook)}
            kinds={kinds}
            contextOrganisationId={read.contextOrganisationId}
          />
        </SectionCard>
      )}
    </PageStack>,
  );
}
