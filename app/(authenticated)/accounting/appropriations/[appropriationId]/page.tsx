import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import PieChartOutlined from '@mui/icons-material/PieChartOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import type { Appropriation } from '@/modules/accounting/appropriations/appropriation-contract';
import {
  appropriationNextSteps,
  canReadAppropriations,
  isRejectedDraft,
} from '@/modules/accounting/appropriations/appropriation-rules';
import {
  APPROPRIATION_SECTIONS,
  appropriationEditHref,
  type AppropriationSection,
} from '@/modules/accounting/appropriations/appropriation-sections';
import {
  findAppropriationJournal,
  getAppropriation,
  isAppropriationNotFound,
} from '@/modules/accounting/appropriations/appropriation-service';
import { AppropriationActionBar } from '@/modules/accounting/appropriations/components/appropriation-action-bar';
import { AppropriationFacts } from '@/modules/accounting/appropriations/components/appropriation-facts';
import { AppropriationLinesTable } from '@/modules/accounting/appropriations/components/appropriation-lines-table';
import { AppropriationStatusChip } from '@/modules/accounting/appropriations/components/appropriation-status-chip';
import { journalLineAccountNames } from '@/modules/accounting/journals/account-options';
import type { PostedJournalSummary } from '@/modules/accounting/posted-journals/posted-contract';
import {
  canPostPriorPeriod,
  reversalDateRule,
} from '@/modules/accounting/posted-journals/posted-rules';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Surplus appropriation' };

const EYEBROW = `${accountingWorkspace.name} · Surplus appropriation`;
const NOTE_NO_CHART = 'Account names need access to the chart of accounts.';

/** What the stored reason was given for, by status. */
const REASON_LEADS: Readonly<Record<string, string | undefined>> = {
  POSTED: 'Approval note',
  CANCELLED: 'Cancelled with this reason',
  REVERSED: 'Reversed with this reason',
};

/** What a reader must know before anything else: why it came back, or what it is waiting for. */
function StatusNote({ appropriation, userId }: { appropriation: Appropriation; userId: string }) {
  const { status, statusReason } = appropriation;
  if (isRejectedDraft(appropriation)) {
    return (
      <Alert severity="warning" role="note">
        <AlertTitle>Rejected: changes needed</AlertTitle>
        {statusReason ?? 'No reason was given.'}
      </Alert>
    );
  }
  if (status === 'PENDING_APPROVAL') {
    // The maker is told in the header that someone else decides.
    if (appropriation.createdBy === userId || appropriation.submittedBy === userId) return null;
    return (
      <Alert severity="info" role="note">
        This is waiting for approval. Check it against the AGM resolution before you decide.
      </Alert>
    );
  }
  const lead = REASON_LEADS[status];
  if (statusReason === null || lead === undefined) return null;
  return (
    <Alert severity="info" role="note">
      {`${lead}: ${statusReason}`}
    </Alert>
  );
}

/** The journal it posted, or a way to it when it couldn't be read or found. */
function JournalCard({
  journal,
  postingDate,
}: {
  journal: PostedJournalSummary | null;
  postingDate: string;
}) {
  const iso = fromWireDate(postingDate);
  return (
    <SectionCard title="Posted journal">
      <Box sx={{ p: 4, display: 'grid', gap: 3 }}>
        <Typography variant="body2">
          {journal === null ? (
            "The journal couldn't be found from here."
          ) : (
            <Link component={NextLink} href={`/accounting/journals/${journal.id}`}>
              {`Journal ${journal.entryNumber}`}
            </Link>
          )}
        </Typography>
        <Typography variant="body2">
          <Link component={NextLink} href={`/accounting/journals?from=${iso}&to=${iso}`}>
            {`All journals dated ${formatBusinessDate(postingDate, 'short')}`}
          </Link>
        </Typography>
      </Box>
    </SectionCard>
  );
}

interface AppropriationPageProps {
  params: Promise<{ appropriationId: string }>;
}

/** One appropriation: its status and actions, facts, transfers, and the journal it posted. */
export default async function AppropriationPage({ params }: AppropriationPageProps) {
  const { appropriationId } = await params;
  if (!UUID_PATTERN.test(appropriationId)) notFound();

  const plain = (content: ReactNode) => (
    <>
      <PageHeader eyebrow={EYEBROW} title="Surplus appropriation" />
      <Paper>{content}</Paper>
    </>
  );
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!resolved || !canReadAppropriations(holder)) {
    return plain(
      <ForbiddenState description="Surplus appropriations need access across the organisation." />,
    );
  }

  const read = await load(getAppropriation(appropriationId));
  if (!read.ok) {
    if (isAppropriationNotFound(read.problem.code)) notFound();
    return plain(<ErrorState problem={read.problem} />);
  }
  const appropriation = read.value;
  const lines = appropriation.lines ?? [];
  const userId = resolved.profile.user_id;
  const next = appropriationNextSteps(holder, appropriation, userId);
  const edit = (section: AppropriationSection) =>
    next.actions.includes('edit') && (
      <Button
        component={NextLink}
        href={appropriationEditHref(appropriation.id, section)}
        variant="outlined"
        aria-label={APPROPRIATION_SECTIONS[section].edit}
        sx={{ minHeight: 44 }}
      >
        Edit
      </Button>
    );
  const showJournal =
    appropriation.postingRequestId !== null && canTenantWide(holder, 'journal.view');

  const [{ accounts }, people, timeZone, journal, business] = await Promise.all([
    journalLineAccountNames(
      holder,
      lines.map((line) => line.accountId),
    ),
    resolveUserNames(
      [
        appropriation.createdBy,
        appropriation.submittedBy,
        appropriation.decidedBy,
        appropriation.reversedBy,
      ].filter((id): id is string => id !== null),
    ),
    getOrganisationTimeZone(),
    showJournal ? load(findAppropriationJournal(appropriation)) : null,
    next.actions.includes('reverse') ? load(getBusinessDate()) : null,
  ]);

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/appropriations', label: 'Back to surplus appropriation' }}
        avatar={{ kind: 'icon', icon: <PieChartOutlined /> }}
        eyebrow={EYEBROW}
        title={`Surplus for the year to ${formatBusinessDate(appropriation.yearEndDate, 'short')}`}
        status={<AppropriationStatusChip status={appropriation.status} />}
        actions={
          <AppropriationActionBar
            appropriationId={appropriation.id}
            rowVersion={appropriation.rowVersion}
            actions={next.actions}
            reversalDate={reversalDateRule(
              appropriation,
              business?.ok ? business.value.date : null,
              canPostPriorPeriod(holder),
            )}
            contextOrganisationId={resolved.context.organization.id}
          />
        }
        note={next.note}
      />
      <PageStack>
        <StatusNote appropriation={appropriation} userId={userId} />
        <SectionCard title="Details" actions={edit('year')}>
          <AppropriationFacts appropriation={appropriation} people={people} timeZone={timeZone} />
        </SectionCard>
        {showJournal && (
          <JournalCard
            journal={journal?.ok ? journal.value : null}
            postingDate={appropriation.postingDate}
          />
        )}
        <SectionCard
          title="Transfers"
          description="What moves out of retained earnings."
          actions={edit('lines')}
        >
          <AppropriationLinesTable
            lines={lines}
            accounts={accounts}
            currency={appropriation.functionalCurrencyCode}
          />
          {!canTenantWide(holder, 'gl_account.view') && (
            <Typography variant="body2" sx={{ p: 4, color: 'text.secondary' }}>
              {NOTE_NO_CHART}
            </Typography>
          )}
        </SectionCard>
      </PageStack>
    </>
  );
}
