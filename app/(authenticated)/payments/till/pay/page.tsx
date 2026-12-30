import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { CashPayoutTable } from '@/modules/payments/cash-out/components/cash-payout-table';
import { FindPayeeForm } from '@/modules/payments/cash-out/components/find-payee-form';
import { PAY_CASH_PATH, payingRefusal } from '@/modules/payments/cash-out/cash-out-rules';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { operatesTills, PAYOUT_VIEW } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { SCOPED_PAYOUTS_NOTE } from '@/modules/payments/payouts/payout-rules';
import { listPayouts, savingsToPay } from '@/modules/payments/payouts/payout-service';

const TITLE = 'Pay cash out';
const SECTION = 'My till';

export const metadata: Metadata = { title: TITLE };

interface PayCashPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Who is owed money in cash, for the reader's own till: one member's, or everybody's. */
export default async function PayCashPage({ searchParams }: PayCashPageProps) {
  const query = toSearchParams(await searchParams);
  const asked = query.get('member') ?? '';
  const memberId = UUID_PATTERN.test(asked) ? asked : undefined;
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const refuse = (description: string, heading?: string) => (
    <PaymentsProblem
      section={SECTION}
      title={TITLE}
      problem={null}
      heading={heading}
      description={description}
    />
  );
  if (!operatesTills(holder)) return refuse("Your role doesn't let you hold a till.");
  const mine = await load(getMyTill());
  if (!mine.ok) return <PaymentsProblem section={SECTION} title={TITLE} problem={mine.problem} />;
  const { held, businessDate } = mine.value;
  const refusal = payingRefusal(held, businessDate, holder);
  if (held === null || refusal !== null) {
    return refuse(refusal ?? 'You have no till open.', 'You can’t pay cash now');
  }
  const [payouts, savings, timeZone] = await Promise.all([
    load(
      listPayouts({
        ...{ channel: 'CASH', status: 'APPROVED' },
        ...(memberId && { memberId }),
        ...parsePaging(query, 20),
      }),
    ),
    load(savingsToPay(memberId)),
    getOrganisationTimeZone(),
  ]);
  if (payouts.ok) {
    const page = lastPageIfPastEnd(payouts.value.page);
    if (page !== null) {
      redirect(hrefWith(PAY_CASH_PATH, query, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = payouts.ok ? payouts.value.items : [];
  const withdrawn = savings.ok ? savings.value.payouts : [];
  const members = await readMembers(
    [...[...items, ...withdrawn].map((payout) => payout.memberId), ...(memberId ? [memberId] : [])],
    holder,
  );
  const one = memberId && (members.get(memberId)?.displayName ?? 'this member');
  const everything = one ? `To be paid to ${one}` : 'Everybody who can be paid now';
  const title = withdrawn.length > 0 ? 'Other money, already approved' : everything;
  const scope = canTenantWide(holder, PAYOUT_VIEW) ? '' : ` ${SCOPED_PAYOUTS_NOTE}`;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`${held.till.name} · what members can be paid in cash now`}
      />
      <PageStack>
        {memberId === undefined && (
          <SectionCard title="Who is at the counter?">
            <FindPayeeForm contextOrganisationId={selected.context.organization.id} />
          </SectionCard>
        )}
        {(withdrawn.length > 0 || !savings.ok || savings.value.capped) && (
          <SectionCard
            title="Savings members are taking out"
            description={`You pay these up to your own limit. Above it, or if you have none, a colleague approves first.${scope}`}
          >
            {!savings.ok ? (
              <ErrorState problem={savings.problem} />
            ) : (
              <Stack spacing={1}>
                {withdrawn.length > 0 && (
                  <CashPayoutTable
                    savings
                    payouts={withdrawn}
                    members={members}
                    timeZone={timeZone}
                  />
                )}
                {savings.value.capped && (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Only the newest 100 cash payouts that wait were looked through. Find the member
                    by their number to see theirs.
                  </Typography>
                )}
              </Stack>
            )}
          </SectionCard>
        )}
        <SectionCard
          title={title}
          description={`Open one to pay it.${scope}`}
          actions={
            one && (
              <Link component={NextLink} href={PAY_CASH_PATH} variant="body2">
                Another member
              </Link>
            )
          }
        >
          {!payouts.ok ? (
            <ErrorState problem={payouts.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title={
                withdrawn.length > 0 ? 'Nothing else to pay in cash' : 'Nothing to pay in cash'
              }
              description={
                one
                  ? 'If they expect money, look for it under Paying members: it may wait for an approval, or be paid another way.'
                  : 'A payout shows here once it is approved and to be paid in cash.'
              }
            />
          ) : (
            <ListNavigationProvider>
              <CashPayoutTable payouts={items} members={members} timeZone={timeZone} />
              <TablePaginationBar page={payouts.value.page} />
            </ListNavigationProvider>
          )}
        </SectionCard>
      </PageStack>
    </>
  );
}
