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
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { getMember } from '@/modules/members/record/member-record-service';
import { HeldMoneyTable } from '@/modules/payments/held/components/held-money-table';
import {
  heldMoneyPath,
  memberPaymentsPath,
  recordsMoneyFrom,
  takesCashFrom,
  usesHeldMoney,
} from '@/modules/payments/held/held-rules';
import { getHeldMoney } from '@/modules/payments/held/held-service';
import { RECEIPT_VIEW, viewsPayouts, viewsReceipts } from '@/modules/payments/payments-permissions';
import { PayoutAccountTable } from '@/modules/payments/payout-accounts/components/payout-account-table';
import { PayoutTable } from '@/modules/payments/payouts/components/payout-table';
import {
  memberPayoutsPath,
  payBackPath,
  paysHeldMoneyBack,
} from '@/modules/payments/payouts/payout-rules';
import { listPayouts } from '@/modules/payments/payouts/payout-service';
import {
  newPayoutAccountPath,
  proposesPayoutAccount,
} from '@/modules/payments/payout-accounts/payout-account-rules';
import { getMemberPayoutAccounts } from '@/modules/payments/payout-accounts/payout-account-service';
import { ReceiptTable } from '@/modules/payments/receipts/components/receipt-table';
import { TakeMoneyButtons } from '@/modules/payments/receipts/components/take-money-buttons';
import {
  receiveFromPath,
  SCOPED_RECEIPTS_NOTE,
  takeCashPath,
} from '@/modules/payments/receipts/receipt-rules';
import { listReceipts } from '@/modules/payments/receipts/receipt-service';

/** The newest payouts on a member's record; the rest are among everybody's. */
const PAYOUTS_SHOWN = 10;

/** What the institution holds for a member, where it pays them, what it paid them, and every payment
 * it received from them. Each part has its own permission. */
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
  const receives = viewsReceipts(holder);
  const readsPayouts = viewsPayouts(holder);
  // An applicant has no account yet, but may be paid back what they had paid.
  const pays = readsPayouts && member.value.admittedOn !== null;
  if (!receives && !readsPayouts) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const [held, receipts, accounts, payouts, branches, timeZone] = await Promise.all([
    receives ? load(getHeldMoney(memberId)) : null,
    receives ? load(listReceipts({ memberId, ...parsePaging(query, 20) })) : null,
    pays ? load(getMemberPayoutAccounts(memberId)) : null,
    readsPayouts ? load(listPayouts({ memberId, page: 0, size: PAYOUTS_SHOWN })) : null,
    getBranchIndex(),
    getOrganisationTimeZone(),
  ]);
  if (receipts?.ok) {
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
  const current = accounts?.ok
    ? accounts.value.filter((one) => one.status === 'PENDING' || one.status === 'APPROVED')
    : [];
  const person = await readPeople(
    current.map(({ proposedBy }) => proposedBy),
    selected.profile,
  );
  return (
    <PageStack>
      {receives && !canTenantWide(holder, RECEIPT_VIEW) && (
        <Alert severity="info" role="note">
          {SCOPED_RECEIPTS_NOTE}
        </Alert>
      )}
      {held && (
        <SectionCard
          title="Money held"
          description="What was left over from the member's payments."
        >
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
              payBackHref={(id) =>
                paysHeldMoneyBack(holder, id) ? payBackPath(memberId, id) : null
              }
            />
          )}
        </SectionCard>
      )}
      {accounts && (
        <SectionCard
          title="Where the member is paid"
          description="Money goes to an account only after a second person approves it."
          actions={
            proposesPayoutAccount(member.value, holder) && (
              <Button
                component={NextLink}
                href={newPayoutAccountPath(memberId)}
                variant="outlined"
                size="small"
              >
                Add an account
              </Button>
            )
          }
        >
          {!accounts.ok ? (
            <ErrorState problem={accounts.problem} />
          ) : current.length === 0 ? (
            <EmptyState
              title="No account yet"
              description="Until there is one, the member is paid in cash or by cheque."
            />
          ) : (
            <PayoutAccountTable accounts={current} person={person} timeZone={timeZone} />
          )}
        </SectionCard>
      )}
      {payouts && (
        <SectionCard
          title="Payouts"
          description="Money the institution paid the member, or still has to."
          actions={
            payouts.ok &&
            payouts.value.page.totalItems > PAYOUTS_SHOWN && (
              <Button
                component={NextLink}
                href={memberPayoutsPath(memberId)}
                variant="outlined"
                size="small"
              >
                {`View all ${String(payouts.value.page.totalItems)} payouts`}
              </Button>
            )
          }
        >
          {!payouts.ok ? (
            <ErrorState problem={payouts.problem} />
          ) : payouts.value.items.length === 0 ? (
            <EmptyState title="No payouts" description="Nothing was paid to the member yet." />
          ) : (
            <PayoutTable payouts={payouts.value.items} timeZone={timeZone} />
          )}
        </SectionCard>
      )}
      {receipts && (
        <SectionCard
          title="Receipts"
          actions={
            <TakeMoneyButtons
              cashHref={takesCashFrom(holder, status) ? takeCashPath(memberId) : null}
              receiveHref={recordsMoneyFrom(holder, status) ? receiveFromPath(memberId) : null}
            />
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
      )}
    </PageStack>
  );
}
