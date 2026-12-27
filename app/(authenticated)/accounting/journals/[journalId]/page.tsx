import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { JournalLinesTable } from '@/modules/accounting/journals/components/journal-lines-table';
import {
  getManualJournal,
  resolveBranchNames,
} from '@/modules/accounting/journals/journal-service';
import { canReadManualJournals } from '@/modules/accounting/journals/journal-rules';
import { canReadAppropriations } from '@/modules/accounting/appropriations/appropriation-rules';
import { canReadOpeningBalances } from '@/modules/accounting/opening-balances/opening-rules';
import { JournalLineageCard } from '@/modules/accounting/posted-journals/components/journal-lineage-card';
import { JournalsOfPosting } from '@/modules/accounting/posted-journals/components/journals-of-posting';
import { JournalTypeChip } from '@/modules/accounting/posted-journals/components/journal-type-chip';
import { PostedJournalFacts } from '@/modules/accounting/posted-journals/components/posted-journal-facts';
import { ReverseJournalButton } from '@/modules/accounting/posted-journals/components/reverse-journal-button';
import {
  getJournalLineage,
  getPostedJournal,
  isPostedJournalHidden,
  isPostedJournalNotFound,
  resolveJournalNumbers,
} from '@/modules/accounting/posted-journals/posted-service';
import {
  canPostBetweenBranches,
  canPostPriorPeriod,
  canReadPostedJournals,
  canReverseJournals,
  reversalBranchId,
  reversalDateRule,
  reversalState,
} from '@/modules/accounting/posted-journals/posted-rules';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Posted journal' };

const EYEBROW = `${accountingWorkspace.name} · Posted journal`;
const FORBIDDEN_LIST = 'Posted journals need the journal view permission.';
const FORBIDDEN_RECORD = "This journal isn't on a branch you can see.";

interface PostedJournalPageProps {
  params: Promise<{ journalId: string }>;
}

/**
 * The posted journal's record (`/accounting/journals/[journalId]`, R3, R16, R17): the hero with the
 * type, the reversed chip and Reverse, the facts, the lines and the lineage. The journal is read
 * first; its lineage, business date, branch and account names, linked numbers and (for a manual
 * source) title are read in parallel after it. A lineage that can't be read is a warning, not a
 * failed page.
 */
export default async function PostedJournalPage({ params }: PostedJournalPageProps) {
  const { journalId } = await params;
  if (!UUID_PATTERN.test(journalId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  if (!resolved || !canReadPostedJournals(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Posted journal" />
        <Paper>
          <ForbiddenState description={FORBIDDEN_LIST} />
        </Paper>
      </>
    );
  }

  const journal = await load(getPostedJournal(journalId));
  if (!journal.ok) {
    if (isPostedJournalNotFound(journal.problem.code)) notFound();
    if (isPostedJournalHidden(journal.problem.code)) {
      return (
        <>
          <PageHeader eyebrow={EYEBROW} title="Posted journal" />
          <Paper>
            <ForbiddenState description={FORBIDDEN_RECORD} />
          </Paper>
        </>
      );
    }
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Posted journal" />
        <Paper>
          <ErrorState problem={journal.problem} />
        </Paper>
      </>
    );
  }

  const record = journal.value;
  const canManual = canReadManualJournals(holder);
  const selectedBranchId = resolved.context.branch?.id ?? null;

  const [lineageRead, business, timeZone, branchNames] = await Promise.all([
    load(getJournalLineage(record.id)),
    load(getBusinessDate()),
    getOrganisationTimeZone(),
    resolveBranchNames(
      [record.branchId, ...record.postingJournals.map((journal) => journal.branchId)].filter(
        (id): id is string => id !== null,
      ),
      resolved.profile,
    ),
  ]);
  const lineage = lineageRead.ok ? lineageRead.value : null;

  const source = lineage?.postingRequest;
  const manualSourceId =
    source?.sourceModule === 'accounting' && source.sourceEntityType === 'MANUAL_JOURNAL'
      ? source.sourceEntityId
      : null;
  const reversalSourceId =
    source?.sourceModule === 'accounting' && source.sourceEntityType === 'JOURNAL_REVERSAL'
      ? source.sourceEntityId
      : null;

  const [numbers, manual] = await Promise.all([
    resolveJournalNumbers([
      record.reversesJournalEntryId,
      record.reversedByJournalEntryId,
      reversalSourceId,
    ]),
    manualSourceId !== null && canManual ? load(getManualJournal(manualSourceId)) : null,
  ]);

  const manualJournal =
    manualSourceId === null
      ? null
      : {
          href: canManual ? `/accounting/manual-journals/${manualSourceId}` : null,
          label:
            manual?.ok === true
              ? `Manual journal: ${manual.value.title}`
              : `Manual journal ${shortId(manualSourceId)}`,
        };

  const openingBatchHref =
    source?.sourceModule === 'accounting' &&
    source.sourceEntityType === 'OPENING_BALANCE_BATCH' &&
    canReadOpeningBalances(holder)
      ? `/accounting/opening-balances/${source.sourceEntityId}`
      : null;

  const appropriationHref =
    source?.sourceModule === 'accounting' &&
    source.sourceEntityType === 'SURPLUS_APPROPRIATION' &&
    canReadAppropriations(holder)
      ? `/accounting/appropriations/${source.sourceEntityId}`
      : null;

  const branchName = record.branchId === null ? null : (branchNames.get(record.branchId) ?? null);
  const branchLabel =
    record.branchId === null
      ? 'All branches'
      : (branchName ?? `Branch ${shortId(record.branchId)}`);
  const reversal = canReverseJournals(holder)
    ? reversalState(record, {
        selectedBranchId,
        branchName: branchNames.get(reversalBranchId(record) ?? '') ?? null,
        callerId: resolved.profile.user_id,
        interBranch: canPostBetweenBranches(holder, selectedBranchId),
      })
    : null;
  const dateRule = reversalDateRule(
    record,
    business.ok ? business.value.date : null,
    canPostPriorPeriod(holder),
  );

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/journals', label: 'Back to posted journals' }}
        avatar={{ kind: 'icon', icon: <MenuBookOutlined /> }}
        eyebrow={EYEBROW}
        title={`Journal ${record.entryNumber}`}
        subtitle={`Posted ${formatBusinessDate(record.postingDate, 'short')} · ${branchLabel}`}
        status={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <JournalTypeChip type={record.entryType} />
            {record.reversedByJournalEntryId !== null && (
              <StatusChip value="REVERSED" label="Reversed" tone="warning" />
            )}
          </Box>
        }
        actions={
          reversal?.open ? (
            <ReverseJournalButton
              journalId={record.id}
              entryNumber={record.entryNumber}
              postingJournals={record.postingJournals.length}
              date={dateRule}
              contextOrganisationId={resolved.context.organization.id}
            />
          ) : undefined
        }
        note={reversal?.note}
      />
      <PageStack>
        <SectionCard title="Details">
          <PostedJournalFacts
            journal={record}
            branchLabel={branchLabel}
            timeZone={timeZone}
            callerId={resolved.profile.user_id}
            fiscalPeriodHref={
              canTenantWide(holder, 'fiscal_period.view')
                ? `/accounting/fiscal/periods/${record.fiscalPeriodId}`
                : null
            }
          />
        </SectionCard>
        <SectionCard title="Lines">
          <Box sx={{ p: 4 }}>
            <JournalLinesTable
              lines={record.lines}
              functionalCurrency={record.functionalCurrencyCode}
            />
          </Box>
        </SectionCard>
        {record.postingJournals.length > 1 && (
          <SectionCard
            title="Posted together"
            description="This posting covers more than one branch, so it has a journal for each. They are reversed together."
          >
            <Box sx={{ p: 4 }}>
              <JournalsOfPosting
                label="Journals posted together"
                journals={record.postingJournals}
                branchNames={branchNames}
                current={record.id}
              />
            </Box>
          </SectionCard>
        )}
        <JournalLineageCard
          lineage={lineage}
          links={{ manualJournal, openingBatchHref, appropriationHref, numbers }}
        />
      </PageStack>
    </>
  );
}
