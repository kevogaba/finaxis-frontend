import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import BusinessCenterOutlined from '@mui/icons-material/BusinessCenterOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageStack } from '@/components/data-display/page-stack';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant, shortId } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { EmployerActionsBar } from '@/modules/members/employers/components/employer-actions-bar';
import { EmployerProblem } from '@/modules/members/employers/components/employer-problem';
import {
  employerActions,
  EMPLOYERS_PATH,
  lastOutcome,
  proposedChanges,
  waitingProposal,
  type EmployerProposal,
} from '@/modules/members/employers/employer-rules';
import { getEmployer } from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Employer' };

/** What waits, in a sentence. A change shows its values under it. */
const WAITING: Record<EmployerProposal, string> = {
  REGISTRATION: 'This employer is new. Members can be linked to it once it is approved.',
  CHANGE: 'New details were proposed. The ones below stay in use until they are approved.',
  DEACTIVATION: 'A deactivation was proposed. The employer stays active until it is approved.',
  REACTIVATION: 'A reactivation was proposed. The employer stays inactive until it is approved.',
};

interface EmployerPageProps {
  params: Promise<{ employerId: string }>;
}

export default async function EmployerPage({ params }: EmployerPageProps) {
  const { employerId } = await params;
  if (!UUID_PATTERN.test(employerId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!canAnywhere(holder, EMPLOYER_VIEW)) {
    return <EmployerProblem title="Employer" problem={null} />;
  }
  const [result, timeZone] = await Promise.all([
    load(getEmployer(employerId)),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'resource_not_found') notFound();
    return <EmployerProblem title="Employer" problem={result.problem} />;
  }

  const employer = result.value;
  const callerId = selected.profile.user_id;
  const others = [employer.proposedBy, employer.decidedBy].filter(
    (id): id is string => id !== null && id !== callerId,
  );
  const names = await resolveUserNames(others);
  const person = (id: string) =>
    id === callerId ? 'You' : (names.get(id) ?? `User ${shortId(id)}`);

  const proposal = waitingProposal(employer);
  const outcome = lastOutcome(employer);
  const secondPerson = await switchForOwn(
    proposal !== null && employer.proposedBy === callerId,
    'employers',
    holder,
  );
  const actions = employerActions(employer, callerId, holder, secondPerson);
  const changes = proposedChanges(employer);
  const waitingItems: DescriptionItem[] = [
    ...(proposal === 'CHANGE'
      ? [
          { label: 'New name', value: changes.name },
          { label: 'New check-off code', value: changes.checkOffCode },
        ]
      : []),
    { label: 'Proposed by', value: person(employer.proposedBy) },
  ];
  const decidedAt =
    employer.decidedAt === null ? null : formatInstant(employer.decidedAt, timeZone);
  const items: DescriptionItem[] = [
    { label: 'Name', value: employer.name },
    { label: 'Code', value: employer.code },
    { label: 'Check-off code', value: employer.checkOffCode ?? 'None' },
    { label: 'Status', value: <StatusChip value={employer.status} /> },
    ...(outcome !== null && employer.decidedBy !== null
      ? [
          { label: 'Last proposal', value: outcome },
          { label: 'Proposed by', value: person(employer.proposedBy) },
          { label: 'Decided by', value: person(employer.decidedBy) },
          {
            label: `Decided (${timeZone})`,
            value: decidedAt ? `${decidedAt.date} · ${decidedAt.time}` : '—',
          },
        ]
      : []),
    ...(employer.decisionReason === null
      ? []
      : [{ label: 'Reason', value: employer.decisionReason }]),
    { label: 'Employer ID', value: <CopyIdButton value={employer.id} label="Employer ID" /> },
  ];

  return (
    <>
      <RecordHero
        back={{ href: EMPLOYERS_PATH, label: 'Back to employers' }}
        avatar={{ kind: 'icon', icon: <BusinessCenterOutlined /> }}
        eyebrow="Members · Employer"
        title={employer.name}
        subtitle={employer.code}
        status={<StatusChip value={employer.status} />}
        actions={
          actions.length > 0 ? (
            <EmployerActionsBar
              employerId={employer.id}
              rowVersion={employer.rowVersion}
              name={employer.name}
              actions={actions}
              proposal={proposal}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={
          actions.includes('withdraw') && !actions.includes('approve')
            ? 'You proposed this, so someone else must approve or reject it.'
            : undefined
        }
      />
      <PageStack>
        {proposal !== null && (
          <SectionCard title="Waiting for approval" description={WAITING[proposal]}>
            <DescriptionList items={waitingItems} />
          </SectionCard>
        )}
        <SectionCard title="Details">
          <DescriptionList items={items} />
        </SectionCard>
      </PageStack>
    </>
  );
}
