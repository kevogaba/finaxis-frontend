import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { MemberAccountsSection } from '@/modules/deposits/accounts/components/member-accounts-section';
import { OpenAccountAction } from '@/modules/deposits/accounts/components/open-account-action';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { memberDepositsPath, opensFor } from '@/modules/deposits/accounts/deposit-account-rules';
import { getMemberStatement } from '@/modules/deposits/accounts/deposit-account-service';
import { accountFamilies } from '@/modules/deposits/deposits-permissions';
import { FAMILIES, familyInfo } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { getMember } from '@/modules/members/record/member-record-service';

/** What the member saves, the two families apart: never one sum of both. */
export default async function MemberDepositsPage({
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
  if (accountFamilies(holder).length === 0) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const paging = parsePaging(query, ACCOUNT_PAGE_SIZE);
  const read = await load(
    getMemberStatement(memberId, { on: await depositsToday(holder), ...paging }),
  );
  if (!read.ok) {
    return (
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>
    );
  }
  const statement = read.value;
  const sections = FAMILIES.flatMap((family) => {
    const section = statement[family];
    return section === null ? [] : [{ family, ...section }];
  });
  // The platform pages the two together, so the longer one decides how many pages there are.
  const longest = sections.reduce<(typeof sections)[number]['page'] | null>(
    (most, { page }) => (most === null || page.totalItems > most.totalItems ? page : most),
    null,
  );
  const lastPage = longest && lastPageIfPastEnd(longest);
  if (lastPage !== null) {
    redirect(
      hrefWith(memberDepositsPath(memberId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const branches = await resolveBranchNames(
    sections.flatMap(({ items }) => items.map(({ branchId }) => branchId)),
    selected.profile,
  );
  return (
    <PageStack>
      {sections.map(({ family, items, page }, index) => (
        <MemberAccountsSection
          key={family}
          family={family}
          accounts={items}
          actions={
            index === 0 &&
            opensFor(holder, member.value).length > 0 && <OpenAccountAction memberId={memberId} />
          }
          totalItems={page.totalItems}
          scoped={!canTenantWide(holder, familyInfo(family).accountView)}
          branchLabel={(id) => branches.get(id) ?? `Branch ${shortId(id)}`}
        />
      ))}
      {longest !== null && longest.totalPages > 1 && (
        <Paper>
          <TablePaginationBar page={longest} />
        </Paper>
      )}
    </PageStack>
  );
}
