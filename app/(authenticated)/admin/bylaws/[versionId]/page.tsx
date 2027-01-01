import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import {
  depositItems,
  loanItems,
  membershipItems,
  openBylawDecisions,
  paymentItems,
  shareItems,
} from '@/modules/administration/bylaws/bylaw-rules';
import { getBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { BylawDecisionActions } from '@/modules/administration/bylaws/components/bylaw-decision-actions';
import { BylawLegalNotice } from '@/modules/administration/bylaws/components/bylaw-legal-notice';
import { switchForOwn } from '@/modules/administration/settings/settings-service';

export const metadata: Metadata = { title: 'By-law version' };

interface BylawVersionPageProps {
  params: Promise<{ versionId: string }>;
}

export default async function BylawVersionPage({ params }: BylawVersionPageProps) {
  const { versionId } = await params;
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = <PageHeader eyebrow="Administration · By-laws" title="By-law version" />;

  if (!canTenantWide(holder, 'bylaw.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, timeZone] = await Promise.all([
    load(getBylawVersion(versionId)),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    const { problem } = result;
    return (
      <>
        {header}
        <Paper>
          {problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : problem.code === 'resource_not_found' ? (
            <EmptyState
              title="By-law version not found"
              description="No by-law version has this id in your institution."
            />
          ) : (
            <ErrorState problem={problem} />
          )}
        </Paper>
      </>
    );
  }

  const version = result.value;
  const names = await resolveUserNames(
    [version.proposedBy, version.decidedBy].filter((id): id is string => id !== null),
  );
  const person = (id: string | null) => (id === null ? '—' : (names.get(id) ?? id));
  const at = (iso: string | null) => {
    if (iso === null) return '—';
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const from = formatBusinessDate(version.effectiveFrom, 'short');
  const to = version.effectiveTo === null ? null : formatBusinessDate(version.effectiveTo, 'short');
  const title = `Version ${version.versionNumber}`;

  const details: DescriptionItem[] = [
    { label: 'In force from', value: from },
    { label: 'In force to', value: to ?? 'Open' },
    { label: 'Proposed by', value: person(version.proposedBy) },
    { label: `Proposed (${timeZone})`, value: at(version.proposedAt) },
    { label: 'Decided by', value: person(version.decidedBy) },
    { label: `Decided (${timeZone})`, value: at(version.decidedAt) },
    { label: 'Decision reason', value: version.decisionReason ?? '—' },
    {
      label: 'Version ID',
      value: <CopyIdButton value={version.id} label="By-law version ID" />,
    },
  ];

  const callerId = selected.kind === 'resolved' ? selected.profile.user_id : '';
  const { decisions, note } = openBylawDecisions({
    status: version.status,
    proposedBy: version.proposedBy,
    callerId,
    beyondLaw: version.legalLimitBreaches.length > 0,
    holder,
    secondPerson: await switchForOwn(
      version.status === 'PENDING' && version.proposedBy === callerId,
      'bylaws',
      holder,
    ),
  });

  return (
    <>
      <RecordHero
        back={{ href: '/admin/bylaws', label: 'Back to by-laws' }}
        avatar={{ kind: 'icon', icon: <MenuBookOutlined /> }}
        eyebrow="Administration · By-laws"
        title={title}
        subtitle={to === null ? `From ${from}` : `${from} to ${to}`}
        status={<StatusChip value={version.status} />}
        actions={
          decisions.length > 0 ? (
            <BylawDecisionActions
              versionId={version.id}
              subject={title}
              decisions={decisions}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          ) : undefined
        }
        note={note ?? undefined}
      />
      <PageStack>
        <BylawLegalNotice version={version} />
        <SectionCard title="Membership" description="Who may join, and how they leave.">
          <DescriptionList items={membershipItems(version.parameters)} />
        </SectionCard>
        <SectionCard
          title="Shares and dividends"
          description="What members hold, and how a dividend is worked out and paid."
        >
          <DescriptionList items={shareItems(version.parameters)} />
        </SectionCard>
        <SectionCard title="Payments" description="How a member's money is used when it comes in.">
          <DescriptionList items={paymentItems(version.parameters)} />
        </SectionCard>
        <SectionCard
          title="Deposits and savings"
          description="What members pay in each month, the interest on it, and notice."
        >
          <DescriptionList items={depositItems(version.parameters)} />
        </SectionCard>
        <SectionCard title="Loans" description="Rules for every loan, whatever the product.">
          <DescriptionList items={loanItems(version.parameters)} />
        </SectionCard>
        <SectionCard
          title="Details"
          description="When it applies, and who proposed and decided it."
        >
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
