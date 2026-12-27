import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { getMember } from '@/modules/members/record/member-record-service';
import { HeldMoneyTable } from '@/modules/payments/held/components/held-money-table';
import {
  heldMoneyPath,
  memberPaymentsPath,
  takesCashFrom,
  usesHeldMoney,
} from '@/modules/payments/held/held-rules';
import { getHeldMoney } from '@/modules/payments/held/held-service';
import { RECEIPT_VIEW, viewsReceipts } from '@/modules/payments/payments-permissions';
import { ReceiptTable } from '@/modules/payments/receipts/components/receipt-table';
import { SCOPED_RECEIPTS_NOTE, takeCashPath } from '@/modules/payments/receipts/receipt-rules';
import { listReceipts } from '@/modules/payments/receipts/receipt-service';

/** What the institution holds for a member, and every payment it received from them. */
export default async function MemberPaymentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const query = toSearchParams(await searchParams);
  const [member, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    getCurrentContextProfile(),
  ]);
  if (!member.ok || selected.kind !== 'resolved') return null; // the layout renders the failure
  const holder = permissionHolder(selected.profile);
  if (!viewsReceipts(holder)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const [held, receipts, branches] = await Promise.all([
    load(getHeldMoney(memberId)),
    load(listReceipts({ memberId, ...parsePaging(query, 20) })),
    getBranchIndex(),
  ]);
  if (receipts.ok) {
    const lastPage = lastPageIfPastEnd(receipts.value.page);
    if (lastPage !== null) {
      redirect(
        hrefWith(memberPaymentsPath(memberId), query, {
          page: lastPage === 0 ? null : String(lastPage),
        }),
      );
    }
  }
  const { status } = member.value;
  return (
    <PageStack>
      {!canTenantWide(holder, RECEIPT_VIEW) && (
        <Alert severity="info" role="note">
          {SCOPED_RECEIPTS_NOTE}
        </Alert>
      )}
      <SectionCard title="Money held" description="What was left over from the member's payments.">
        {!held.ok ? (
          <ErrorState problem={held.problem} />
        ) : held.value.branches.length === 0 ? (
          <EmptyState
            title="Nothing is held"
            description="Money left over from a payment shows here."
          />
        ) : (
          <HeldMoneyTable
            held={held.value}
            branchLabel={(id) => branches.get(id)?.name ?? `Branch ${shortId(id)}`}
            hrefFor={(id) =>
              usesHeldMoney(holder, status, id) ? heldMoneyPath(memberId, id) : null
            }
          />
        )}
      </SectionCard>
      <SectionCard
        title="Receipts"
        actions={
          takesCashFrom(holder, status) && (
            <Button
              component={NextLink}
              href={takeCashPath(memberId)}
              variant="outlined"
              size="small"
            >
              Take cash
            </Button>
          )
        }
      >
        {!receipts.ok ? (
          <ErrorState problem={receipts.problem} />
        ) : receipts.value.items.length === 0 ? (
          <EmptyState title="No receipts" description="The member hasn't paid anything yet." />
        ) : (
          <>
            <ReceiptTable receipts={receipts.value.items} />
            <TablePaginationBar page={receipts.value.page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
