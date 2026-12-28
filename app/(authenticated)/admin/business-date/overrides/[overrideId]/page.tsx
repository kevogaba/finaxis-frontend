import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import EventOutlined from '@mui/icons-material/EventOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { OverrideActions } from '@/modules/administration/business-date/components/override-actions-bar';
import {
  OVERRIDE_LABELS,
  OVERRIDE_TONES,
  overrideActs,
  OVERRIDES_PATH,
} from '@/modules/administration/business-date/override-rules';
import {
  getOverride,
  readOverrideSwitch,
} from '@/modules/administration/business-date/override-service';
import { problemName } from '@/modules/administration/business-date/readiness-rules';

export const metadata: Metadata = { title: 'Request to end a day anyway' };

const DECISIONS = { REJECTED: 'Rejected by', WITHDRAWN: 'Withdrawn by' } as const;

/** One request to end a day with things unfinished: what they are, why, and the decision. */
export default async function OverridePage({
  params,
}: {
  params: Promise<{ overrideId: string }>;
}) {
  const { overrideId } = await params;
  if (!UUID_PATTERN.test(overrideId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getOverride(overrideId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Administration" title="Request to end a day anyway" />
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }
  const override = read.value;
  const holder = permissionHolder(selected.profile);
  const [current, secondPerson, timeZone, names] = await Promise.all([
    load(getBusinessDate()),
    readOverrideSwitch(holder),
    getOrganisationTimeZone(),
    resolveUserNames([override.proposedBy, override.decidedBy].filter((id) => id !== null)),
  ]);
  const openDay = current.ok && current.value.status === 'OPEN' ? current.value.date : null;
  const { acts, note } = overrideActs(override, openDay, {
    userId: selected.profile.user_id,
    holder,
    secondPerson,
  });
  const day = formatBusinessDate(override.date, 'long');
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const by = (id: string, instant: string) => `${names.get(id) ?? shortId(id)} · ${at(instant)}`;
  const { status, decidedBy, decidedAt } = override;
  const items: DescriptionItem[] = [
    { label: 'Why', value: override.reason ?? 'Not recorded' },
    { label: 'Asked by', value: by(override.proposedBy, override.proposedAt) },
    ...(decidedBy === null || decidedAt === null
      ? []
      : [
          {
            label:
              status === 'REJECTED' || status === 'WITHDRAWN' ? DECISIONS[status] : 'Approved by',
            value: `${by(decidedBy, decidedAt)}${override.selfApproved ? ' · their own request' : ''}`,
          },
        ]),
    ...(override.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: override.decisionReason }]),
    ...(override.usedAt === null ? [] : [{ label: 'Day ended', value: at(override.usedAt) }]),
    { label: 'Request ID', value: <CopyIdButton value={override.id} label="Request ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: OVERRIDES_PATH, label: 'Back to requests' }}
        avatar={{ kind: 'icon', icon: <EventOutlined /> }}
        eyebrow="Administration · Request to end a day anyway"
        title={day}
        status={
          <StatusChip
            value={status}
            label={OVERRIDE_LABELS[status]}
            tone={OVERRIDE_TONES[status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <OverrideActions
              overrideId={override.id}
              day={day}
              acts={acts}
              othersEnd={secondPerson !== 'off'}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <SectionCard
          title="What would be left unfinished"
          description="As it was when this was asked. It covers these and nothing else, on this day only."
        >
          <Box component="ul" sx={{ m: 0, py: 3, pl: 9, pr: 4 }}>
            {override.failedChecks.map((code) => (
              <Typography component="li" variant="body2" key={code}>
                {problemName(code)}
              </Typography>
            ))}
          </Box>
        </SectionCard>
        <SectionCard title="The request" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={items} />
        </SectionCard>
      </PageStack>
    </>
  );
}
