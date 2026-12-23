import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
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
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { OPEN_ENDED } from '@/modules/administration/regulatory-profile/profile-rules';
import { resolvePlatformUserNames } from '@/modules/platform-administration/audit/audit-service';
import {
  isSeedActor,
  personLabel,
} from '@/modules/platform-administration/regulatory/binding-rules';
import { VersionDiffTable } from '@/modules/platform-administration/regulatory/components/version-diff-table';
import { PackVersionDecisionActions } from '@/modules/platform-administration/regulatory/components/pack-version-decision-actions';
import { VersionParameterTable } from '@/modules/platform-administration/regulatory/components/version-parameter-table';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import {
  diffPackVersion,
  getPackVersion,
  getRegulatoryPack,
} from '@/modules/platform-administration/regulatory/pack-service';
import {
  FIRST_VERSION_NOTE,
  NO_PARAMETERS_NOTE,
  PACK_VERSION_STATUS_LABELS,
  versionActs,
} from '@/modules/platform-administration/regulatory/pack-rules';

export const metadata: Metadata = { title: 'Regulatory pack version' };

const EYEBROW = 'Platform administration · Regulatory pack version';
const VIEW = 'regulatory_pack.view';
/** The platform's instants are shown in UTC; the page says so once. */
const INSTANT_ZONE = 'UTC';
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RegulatoryPackVersionPageProps {
  params: Promise<{ packId: string; versionId: string }>;
}

/** An instant with the person who made it, on two lines; a missing instant shows the person alone. */
function stamped(
  at: string | null,
  by: string | null,
  callerId: string | null,
  names: ReadonlyMap<string, string>,
) {
  const when = at === null ? null : formatInstant(at, INSTANT_ZONE);
  return (
    <>
      {when !== null && <span style={{ display: 'block' }}>{`${when.date}, ${when.time}`}</span>}
      <span style={{ display: 'block' }}>{personLabel(by, callerId, names)}</span>
    </>
  );
}

/**
 * One version of a regulatory pack: its facts and who acted on it, the changes from the version
 * before it, and its parameters at their current revision. The header holds the caller's open acts.
 */
export default async function RegulatoryPackVersionPage({
  params,
}: RegulatoryPackVersionPageProps) {
  const { packId, versionId } = await params;
  // Both ids are checked before any read (rule 7).
  if (!isPackId(packId) || !UUID_SHAPE.test(versionId)) notFound();

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const callerId = resolved?.profile.user_id ?? null;

  if (!canTenantWide(holder, VIEW)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Regulatory pack version" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [pack, version, diff] = await Promise.all([
    load(getRegulatoryPack(packId)),
    load(getPackVersion(packId, versionId)),
    load(diffPackVersion(packId, versionId)),
  ]);

  const failure = !pack.ok ? pack.problem : !version.ok ? version.problem : null;
  if (failure !== null || !pack.ok || !version.ok) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Regulatory pack version" />
        <Paper>
          {failure?.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            failure && <ErrorState problem={failure} />
          )}
        </Paper>
      </>
    );
  }

  const facts = version.value;
  const packHref = `/platform-admin/regulatory-packs/${packId}`;
  const { acts, note } = versionActs({
    status: facts.status,
    isAuthor: callerId !== null && callerId === facts.proposedBy,
    isSubmitter: callerId !== null && callerId === facts.submittedBy,
    canPropose: canAllTenantWide(holder, withViews(['regulatory_pack.propose'])),
    canApprove: canAllTenantWide(holder, withViews(['regulatory_pack.approve'])),
    packRetired: pack.value.status === 'RETIRED',
  });
  // The migration sentinels are labelled by personLabel and never looked up: they are not users.
  const names = await resolvePlatformUserNames(
    [facts.proposedBy, facts.submittedBy, facts.approvedBy].filter(
      (id): id is string => id !== null && !isSeedActor(id),
    ),
  );

  const items: DescriptionItem[] = [
    {
      label: 'Status',
      value: <StatusChip value={facts.status} label={PACK_VERSION_STATUS_LABELS[facts.status]} />,
    },
    { label: 'Effective from', value: formatBusinessDate(facts.effectiveFrom, 'short') },
    {
      label: 'Effective to',
      value:
        facts.effectiveTo === null ? OPEN_ENDED : formatBusinessDate(facts.effectiveTo, 'short'),
    },
    { label: 'Change summary', value: facts.changeSummary },
    { label: 'Parameter revision', value: String(facts.parameterRevision) },
    { label: 'Content digest', value: facts.contentDigest ?? 'Not recorded yet' },
    { label: 'Proposed by', value: stamped(null, facts.proposedBy, callerId, names) },
    { label: 'Submitted', value: stamped(facts.submittedAt, facts.submittedBy, callerId, names) },
    { label: 'Approved', value: stamped(facts.approvedAt, facts.approvedBy, callerId, names) },
  ];
  if (facts.statusReason !== null) {
    items.push({ label: 'Status reason', value: facts.statusReason });
  }

  return (
    <>
      <RecordHero
        back={{ href: packHref, label: 'Back to regulatory pack' }}
        avatar={{ kind: 'icon', icon: <GavelOutlined /> }}
        eyebrow={EYEBROW}
        title={`Version ${facts.versionNumber}`}
        subtitle={pack.value.name}
        status={
          <StatusChip value={facts.status} label={PACK_VERSION_STATUS_LABELS[facts.status]} />
        }
        actions={
          acts.length > 0 ? (
            <PackVersionDecisionActions
              packId={packId}
              versionId={versionId}
              versionNumber={facts.versionNumber}
              packName={pack.value.name}
              acts={acts}
              editHref={`${packHref}/versions/${versionId}/edit`}
              contextOrganisationId={resolved?.context.organization.id}
            />
          ) : undefined
        }
        note={note ?? undefined}
      />
      <PageStack>
        <SectionCard title="Details">
          <DescriptionList items={items} />
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', display: 'block', px: 4.5, pb: 4.5 }}
          >
            Submission and approval times are shown in UTC.
          </Typography>
        </SectionCard>

        <SectionCard
          title="Changes from the previous version"
          description="Parameters added, removed or changed, with their value and citation before and after."
        >
          {!diff.ok ? (
            <ErrorState problem={diff.problem} />
          ) : (
            <Box>
              {diff.value.againstVersionId === null && (
                <Typography variant="body2" sx={{ color: 'text.secondary', px: 4.5, py: 2 }}>
                  {FIRST_VERSION_NOTE}
                </Typography>
              )}
              {diff.value.differences.length === 0 ? (
                <EmptyState
                  title="No changes"
                  description="No parameter differs from the previous version."
                />
              ) : (
                <VersionDiffTable differences={diff.value.differences} />
              )}
            </Box>
          )}
        </SectionCard>

        <SectionCard
          title="Parameters"
          description="The values this version sets, each with the source it cites."
        >
          {facts.parameters.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'text.secondary', px: 4.5, py: 2 }}>
              {NO_PARAMETERS_NOTE}
            </Typography>
          ) : (
            <VersionParameterTable parameters={facts.parameters} />
          )}
        </SectionCard>
      </PageStack>
    </>
  );
}
