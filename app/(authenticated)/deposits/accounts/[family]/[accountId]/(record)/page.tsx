import { notFound, redirect } from 'next/navigation';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate, shortId } from '@/lib/format';
import { DepositMovementTable } from '@/modules/deposits/accounts/components/deposit-movement-table';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import {
  accountPath,
  holdOf,
  interestRouteText,
  memberDepositsPath,
  monthlyText,
} from '@/modules/deposits/accounts/deposit-account-rules';
import {
  getDepositAccount,
  getDepositStatement,
  listDepositMovements,
  monthlyAmountNow,
} from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { WaitingRequest } from '@/modules/deposits/requests/components/waiting-request';
import { waitingRequest } from '@/modules/deposits/requests/deposit-request-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { WaitingNotices } from '@/modules/deposits/withdrawals/components/waiting-notices';
import { listWithdrawals } from '@/modules/deposits/withdrawals/withdrawal-service';
import { termItems } from '@/modules/deposits/terms/term-rules';
import { getRunningTerm, targetOf } from '@/modules/deposits/terms/term-service';
import { readBylaws } from '@/modules/shares/accounts/share-account-service';

/** The newest announced withdrawals the overview shows; the list has the rest. */
const NOTICES_SHOWN = 5;

interface DepositAccountPageProps {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the account holds, and everything that moved it. */
export default async function DepositAccountPage({
  params,
  searchParams,
}: DepositAccountPageProps) {
  const { family: slug, accountId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, family)) return null; // the layout says so
  const [read, movements, today] = await Promise.all([
    load(getDepositAccount(family, accountId)), // cached: the layout's read
    load(listDepositMovements(family, accountId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
    depositsToday(holder),
  ]);
  if (!read.ok) return null; // the layout renders the failure
  const { account, child } = read.value;
  const lastPage = movements.ok ? lastPageIfPastEnd(movements.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(accountPath(family, accountId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const [members, bylaws, monthly, now, notices, waiting] = await Promise.all([
    readMembers([account.memberId], holder),
    family === 'bosa' ? readBylaws(holder) : null,
    family === 'bosa' ? load(monthlyAmountNow(accountId, today)) : null,
    // Only a statement says what is held in all and what interest was earned so far.
    load(getDepositStatement(family, accountId, { from: today, to: today, cursor: null, size: 1 })),
    family === 'savings'
      ? load(listWithdrawals({ accountId, status: 'NOTICE', page: 0, size: NOTICES_SHOWN }))
      : null,
    waitingRequest(family, accountId), // cached: the layout's read, for whoever can ask
  ]);
  const member = members.get(account.memberId);
  const money = (amount: string) => formatMoney(amount, account.currencyCode);
  const day = (date: string) => formatBusinessDate(date, 'short');
  const { savings } = account;
  const hold = holdOf(account, now.ok ? now.value.heldAmount : null);
  const items = [
    {
      label: 'Member',
      value: member ? (
        <Link component={NextLink} href={memberDepositsPath(account.memberId)}>
          {member.displayName}
        </Link>
      ) : (
        `Member ${shortId(account.memberId)}`
      ),
    },
    { label: 'Balance', value: money(account.balance) },
    ...(hold.held === null
      ? []
      : [{ label: 'On hold for loans or a legal order', value: money(hold.held) }]),
    ...(hold.free === null ? [] : [{ label: 'Not on hold', value: money(hold.free) }]),
    ...(savings === null
      ? [
          ...(account.status === 'CLOSED'
            ? []
            : [
                {
                  label: 'To pay each month',
                  value:
                    monthly?.ok === false
                      ? 'Couldn’t be read. Refresh the page to try again.'
                      : monthlyText(monthly?.value ?? null, bylaws),
                },
              ]),
          {
            label: 'Yearly interest goes to',
            value: interestRouteText(account.interestRoute, bylaws),
          },
        ]
      : [
          ...(now.ok
            ? [{ label: 'Interest not yet added', value: money(now.value.accruedInterest) }]
            : []),
          ...(child
            ? [{ label: 'Saved for', value: `${child.name}, born ${day(child.bornOn)}` }]
            : []),
          ...(savings.target
            ? [
                {
                  label: 'Saving towards',
                  value: `${money(savings.target.amount)} by ${day(savings.target.on)}`,
                },
              ]
            : []),
          ...(savings.lastMemberActivityOn === null
            ? []
            : [{ label: 'Last used by the member', value: day(savings.lastMemberActivityOn) }]),
          ...(savings.dormantSince === null
            ? []
            : [{ label: 'Dormant since', value: day(savings.dormantSince) }]),
        ]),
    { label: 'Opened', value: day(account.openedOn) },
    ...(account.closedOn === null ? [] : [{ label: 'Closed', value: day(account.closedOn) }]),
  ];
  const running = savings?.termRunning ? await load(getRunningTerm(accountId)) : null;
  const target = running?.ok && running.value ? await targetOf(account, running.value) : null;
  const request = waiting.ok ? waiting.value.request : null;
  return (
    <PageStack>
      {request && <WaitingRequest family={family} request={request} />}
      <SectionCard
        title="Details"
        description={
          savings === null
            ? 'This money backs loans. It is paid back only when the member leaves.'
            : savings.termRunning
              ? 'This money is placed. Nothing goes in or out until the deposit ends.'
              : undefined
        }
      >
        <DescriptionList items={items} />
        {!now.ok && <ErrorState problem={now.problem} />}
      </SectionCard>
      {running?.ok === false && (
        <SectionCard title="This deposit">
          <ErrorState problem={running.problem} />
        </SectionCard>
      )}
      {running?.ok && running.value && (
        <SectionCard title="This deposit">
          <DescriptionList items={termItems(running.value, target)} />
        </SectionCard>
      )}
      {notices?.ok === false && (
        <SectionCard title="Notice given">
          <ErrorState problem={notices.problem} />
        </SectionCard>
      )}
      {notices?.ok === true && notices.value.items.length > 0 && (
        <WaitingNotices
          notices={notices.value.items}
          total={notices.value.page.totalItems}
          today={today}
        />
      )}
      <ListNavigationProvider>
        <SectionCard title="Movements" description="Everything that changed it, the newest first.">
          <ListNavigationProgress />
          <ListBusyRegion>
            {!movements.ok ? (
              <ErrorState problem={movements.problem} />
            ) : movements.value.items.length === 0 ? (
              <EmptyState
                title="No movements yet"
                description="Money paid in, taken out and earned shows here."
              />
            ) : (
              <>
                <DepositMovementTable movements={movements.value.items} />
                <TablePaginationBar page={movements.value.page} />
              </>
            )}
          </ListBusyRegion>
        </SectionCard>
      </ListNavigationProvider>
    </PageStack>
  );
}
