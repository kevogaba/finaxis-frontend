import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import EventRepeatOutlined from '@mui/icons-material/EventRepeatOutlined';
import Paper from '@mui/material/Paper';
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
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ACCOUNT_PAGE_SIZE } from '@/modules/deposits/accounts/deposit-account-query';
import { changesAccount } from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyOfSlug } from '@/modules/deposits/families';
import { InstructionActionsBar } from '@/modules/deposits/instructions/components/instruction-actions-bar';
import { InstructionRunTable } from '@/modules/deposits/instructions/components/instruction-tables';
import {
  actsOn,
  INSTRUCTION_STATUS,
  instructionItems,
  instructionPath,
  instructionsPath,
} from '@/modules/deposits/instructions/instruction-rules';
import {
  accountNames,
  findInstruction,
  listRuns,
} from '@/modules/deposits/instructions/instruction-service';

const TITLE = 'Standing instruction';
const EYEBROW = 'Deposits and savings · Account';
export const metadata: Metadata = { title: TITLE };

interface InstructionPageProps {
  params: Promise<{ family: string; accountId: string; instructionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One standing instruction: what it moves, and what became of each of its days. */
export default async function InstructionPage({ params, searchParams }: InstructionPageProps) {
  const { family, accountId, instructionId } = await params;
  if (
    familyOfSlug(family) !== 'savings' ||
    !UUID_PATTERN.test(accountId) ||
    !UUID_PATTERN.test(instructionId)
  ) {
    notFound();
  }
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsAccounts(holder, 'savings')) {
    return <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={null} />;
  }
  const [read, found] = await Promise.all([
    load(getDepositAccount('savings', accountId)),
    load(findInstruction(accountId, instructionId)),
  ]);
  if (!read.ok || !found.ok) {
    const problem = read.ok ? (found.ok ? null : found.problem) : read.problem;
    return <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={problem} />;
  }
  const { account } = read.value;
  const instruction = found.value;
  const back = { href: instructionsPath(accountId), label: 'Back to standing instructions' };
  const avatar = { kind: 'icon', icon: <EventRepeatOutlined /> } as const;
  if (instruction === null) {
    return (
      <>
        <RecordHero back={back} avatar={avatar} eyebrow={EYEBROW} title={TITLE} />
        <Paper>
          <EmptyState
            title="Instruction not found"
            description="It isn’t among the newest 100 of this account."
          />
        </Paper>
      </>
    );
  }
  const [runs, accounts] = await Promise.all([
    load(listRuns(accountId, instructionId, parsePaging(query, ACCOUNT_PAGE_SIZE))),
    instruction.toAccountId === null ? new Map<string, string>() : accountNames(account, holder),
  ]);
  const lastPage = runs.ok ? lastPageIfPastEnd(runs.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(instructionPath(accountId, instructionId), query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const { label, tone } = INSTRUCTION_STATUS[instruction.status];
  const acts = changesAccount(holder, 'savings', account) && actsOn(instruction.status).length > 0;
  return (
    <>
      <RecordHero
        back={back}
        avatar={avatar}
        eyebrow={EYEBROW}
        title={TITLE}
        subtitle={`${account.accountNumber} · ${account.productName}`}
        status={<StatusChip value={instruction.status} label={label} tone={tone} />}
        actions={
          acts && (
            <InstructionActionsBar
              accountId={accountId}
              instructionId={instructionId}
              status={instruction.status}
              contextOrganisationId={selected.context.organization.id}
            />
          )
        }
      />
      <PageStack>
        <SectionCard title="Instruction">
          <DescriptionList items={instructionItems(instruction, account.currencyCode, accounts)} />
        </SectionCard>
        <ListNavigationProvider>
          <SectionCard title="History" description="What became of each day, the newest first.">
            <ListNavigationProgress />
            <ListBusyRegion>
              {!runs.ok ? (
                <ErrorState problem={runs.problem} />
              ) : runs.value.items.length === 0 ? (
                <EmptyState
                  title="Nothing has happened yet"
                  description="Its first day hasn’t come."
                />
              ) : (
                <>
                  <InstructionRunTable runs={runs.value.items} />
                  <TablePaginationBar page={runs.value.page} />
                </>
              )}
            </ListBusyRegion>
          </SectionCard>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
