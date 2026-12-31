import { notFound, redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { InstructionTable } from '@/modules/deposits/instructions/components/instruction-tables';
import {
  hasInstructions,
  instructionsPath,
  instructionTargets,
  newInstructionPath,
} from '@/modules/deposits/instructions/instruction-rules';
import {
  accountNames,
  lastRuns,
  listInstructions,
} from '@/modules/deposits/instructions/instruction-service';

interface InstructionsPageProps {
  params: Promise<{ family: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the member wants moved from the account again and again. */
export default async function InstructionsPage({ params, searchParams }: InstructionsPageProps) {
  const { family, accountId } = await params;
  if (familyOfSlug(family) !== 'savings') notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, 'savings')) return null; // the layout says so
  const [read, list] = await Promise.all([
    load(getDepositAccount('savings', accountId)), // cached: the layout's read
    load(listInstructions(accountId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
  ]);
  if (!read.ok) return null; // the layout renders the failure
  const { account } = read.value;
  if (!hasInstructions(account)) notFound();
  const lastPage = list.ok ? lastPageIfPastEnd(list.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(instructionsPath(accountId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const items = list.ok ? list.value.items : [];
  const [accounts, runs] = await Promise.all([
    items.some(({ toAccountId }) => toAccountId !== null)
      ? accountNames(account, holder)
      : new Map<string, string>(),
    lastRuns(accountId, items),
  ]);
  return (
    <ListNavigationProvider>
      <SectionCard
        title="Standing instructions"
        description="What the member wants moved again and again. An instruction never changes: end it and make another."
        actions={
          instructionTargets(holder, account).length > 0 && (
            <Button component={NextLink} href={newInstructionPath(accountId)} variant="outlined">
              New instruction
            </Button>
          )
        }
      >
        <ListNavigationProgress />
        <ListBusyRegion>
          {!list.ok ? (
            <ErrorState problem={list.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No standing instructions"
              description="Savings can be moved on set days to another account, to what the member owes, or to the member."
            />
          ) : (
            <>
              <InstructionTable
                accountId={accountId}
                currencyCode={account.currencyCode}
                instructions={items}
                accounts={accounts}
                lastRuns={runs}
              />
              <TablePaginationBar page={list.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
