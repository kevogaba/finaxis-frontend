import { redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { getMember } from '@/modules/members/record/member-record-service';
import { ShareAccountTable } from '@/modules/shares/accounts/components/share-account-table';
import {
  paysForShares,
  recordsPayments,
  sharePaymentPath,
} from '@/modules/shares/accounts/payment-rules';
import { DEFAULT_ACCOUNT_PAGE_SIZE } from '@/modules/shares/accounts/share-account-query';
import {
  holdings,
  memberSharesPath,
  SCOPED_ACCOUNTS_NOTE,
} from '@/modules/shares/accounts/share-account-rules';
import { listShareAccounts, readBylaws } from '@/modules/shares/accounts/share-account-service';
import { SHARE_ACCOUNT_VIEW, viewsShareAccounts } from '@/modules/shares/shares-permissions';

/** The member's share accounts: one for each product they ever paid into. */
export default async function MemberSharesPage({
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
  if (!viewsShareAccounts(holder)) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const [accounts, bylaws] = await Promise.all([
    load(listShareAccounts({ memberId, ...parsePaging(query, DEFAULT_ACCOUNT_PAGE_SIZE) })),
    readBylaws(holder),
  ]);
  if (!accounts.ok) {
    return (
      <Paper>
        <ErrorState problem={accounts.problem} />
      </Paper>
    );
  }
  const { items, page } = accounts.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(memberSharesPath(memberId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const branches = await resolveBranchNames(
    items.map(({ branchId }) => branchId),
    selected.profile,
  );
  const scoped = !canTenantWide(holder, SHARE_ACCOUNT_VIEW);
  // A reader of some branches may be missing an account, so theirs are never added up as the whole.
  const total = holdings(items, !scoped && page.totalItems === items.length, bylaws);
  return (
    <PageStack>
      {total.length > 0 && (
        <SectionCard title="Shares held">
          <DescriptionList items={total} />
        </SectionCard>
      )}
      <SectionCard
        title="Share accounts"
        description={scoped ? SCOPED_ACCOUNTS_NOTE : undefined}
        actions={
          paysForShares(member.value.status) &&
          recordsPayments(holder) && (
            <Button
              component={NextLink}
              href={sharePaymentPath(memberId)}
              variant="outlined"
              size="small"
            >
              Record payment
            </Button>
          )
        }
      >
        {items.length === 0 ? (
          <EmptyState
            title="No share accounts"
            description="An account opens with the member's first payment for shares."
          />
        ) : (
          <>
            <ShareAccountTable
              accounts={items}
              branchLabel={(id) => branches.get(id) ?? `Branch ${shortId(id)}`}
            />
            <TablePaginationBar page={page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
