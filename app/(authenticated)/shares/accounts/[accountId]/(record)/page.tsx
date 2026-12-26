import { redirect } from 'next/navigation';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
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
import { readMembers } from '@/modules/members/data-requests/request-service';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { ShareMovementTable } from '@/modules/shares/accounts/components/share-movement-table';
import { DEFAULT_ACCOUNT_PAGE_SIZE } from '@/modules/shares/accounts/share-account-query';
import { isReversibleBy, reversesPaymentsOf } from '@/modules/shares/accounts/payment-rules';
import {
  memberSharesPath,
  payoutText,
  shareAccountPath,
} from '@/modules/shares/accounts/share-account-rules';
import {
  getShareAccount,
  listShareMovements,
  readBylaws,
} from '@/modules/shares/accounts/share-account-service';
import { NomineePartsSection } from '@/modules/shares/buildup/components/nominee-parts-section';
import { readNomineeParts } from '@/modules/shares/buildup/buildup-service';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import { getCurrentTerms } from '@/modules/shares/products/share-product-service';
import { asksTransfers, askTransferPath } from '@/modules/shares/requests/request-rules';
import { SHARE_PRODUCT_VIEW } from '@/modules/shares/shares-permissions';

interface ShareAccountPageProps {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the member holds, and everything that moved it. */
export default async function ShareAccountPage({ params, searchParams }: ShareAccountPageProps) {
  const { accountId } = await params;
  const query = toSearchParams(await searchParams);
  const [read, movements, selected] = await Promise.all([
    load(getShareAccount(accountId)), // cached: the layout's read
    load(listShareMovements(accountId, parsePaging(query, DEFAULT_ACCOUNT_PAGE_SIZE))),
    getCurrentContextProfile(),
  ]);
  if (!read.ok || selected.kind !== 'resolved') return null; // the layout renders the failure
  const account = read.value;
  const lastPage = movements.ok ? lastPageIfPastEnd(movements.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(shareAccountPath(accountId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const holder = permissionHolder(selected.profile);
  const [members, terms, bylaws] = await Promise.all([
    readMembers([account.memberId], holder),
    canTenantWide(holder, SHARE_PRODUCT_VIEW) ? load(getCurrentTerms(account.productId)) : null,
    account.payoutRoute === null ? readBylaws(holder) : null,
  ]);
  const member = members.get(account.memberId);
  // Only a member who is leaving can have died, so an account known to be somebody else's never asks.
  // Where the member can't be read the platform is asked: it alone knows who died.
  const nominees =
    member === undefined || member.status === 'EXITING'
      ? await readNomineeParts(account, holder)
      : null;
  const reversible = reversesPaymentsOf(holder, account, selected.context.branch?.id ?? null)
    ? (movements.ok ? movements.value.items : [])
        .filter((movement) => isReversibleBy(movement, selected.profile.user_id))
        .map(({ id }) => id)
    : [];
  const price = terms?.ok ? terms.value.approved?.parValue : undefined;
  return (
    <PageStack>
      <SectionCard title="Details">
        <DescriptionList
          items={[
            {
              label: 'Member',
              value: member ? (
                <Link component={NextLink} href={memberSharesPath(account.memberId)}>
                  {member.displayName}
                </Link>
              ) : (
                `Member ${shortId(account.memberId)}`
              ),
            },
            {
              label: 'Paid for shares',
              value: formatShareAmount(account.paidAmount, account.currencyCode),
            },
            {
              label: 'Whole shares',
              value:
                account.fullShares === null
                  ? "Can't be counted until the product has approved terms"
                  : `${new Intl.NumberFormat('en-GB').format(account.fullShares)}${
                      price === undefined
                        ? ''
                        : ` (${formatShareAmount(price, account.currencyCode)} each)`
                    }`,
            },
            { label: 'Dividends go to', value: payoutText(account.payoutRoute, bylaws) },
            { label: 'Opened', value: formatBusinessDate(account.openedOn, 'short') },
            ...(account.closedOn === null
              ? []
              : [{ label: 'Closed', value: formatBusinessDate(account.closedOn, 'short') }]),
          ]}
        />
      </SectionCard>
      {nominees && (
        <NomineePartsSection
          nominees={nominees}
          transferHref={
            asksTransfers(holder, account) && canAnywhere(holder, MEMBER_VIEW)
              ? askTransferPath(account.id)
              : null
          }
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
                description="Payments, transfers and dividends show here."
              />
            ) : (
              <>
                <ShareMovementTable
                  movements={movements.value.items}
                  reversible={reversible}
                  paidAmount={account.paidAmount}
                  contextOrganisationId={selected.context.organization.id}
                />
                <TablePaginationBar page={movements.value.page} />
              </>
            )}
          </ListBusyRegion>
        </SectionCard>
      </ListNavigationProvider>
    </PageStack>
  );
}
