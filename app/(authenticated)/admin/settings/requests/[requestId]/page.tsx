import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatInstant, shortId } from '@/lib/format';
import { listSettings } from '@/modules/administration/settings/settings-service';
import { SwitchRequestActionsBar } from '@/modules/administration/settings/switch-requests/components/switch-request-actions-bar';
import {
  guardedSwitchLabel,
  mayAskSwitchOff,
  SWITCH_REQUESTS_PATH,
  switchRequestActs,
} from '@/modules/administration/settings/switch-requests/switch-request-rules';
import { getSwitchRequest } from '@/modules/administration/settings/switch-requests/switch-request-service';

export const metadata: Metadata = { title: 'Request to turn a check off' };

export default async function SwitchRequestPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const back = { href: SWITCH_REQUESTS_PATH, label: 'Back to requests' };
  const header = (
    <RecordHero
      back={back}
      avatar={{ kind: 'icon', icon: <RuleOutlined /> }}
      eyebrow="Administration"
      title="Request to turn a check off"
    />
  );
  if (!canTenantWide(holder, 'settings.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [found, settings, timeZone] = await Promise.all([
    load(getSwitchRequest(requestId)),
    load(listSettings()),
    getOrganisationTimeZone(),
  ]);
  if (!found.ok) {
    return (
      <>
        {header}
        <Paper>
          {found.problem.code === 'resource_not_found' ? (
            <EmptyState
              title="Request not found"
              description="No request has this id in your institution."
            />
          ) : (
            <ErrorState problem={found.problem} />
          )}
        </Paper>
      </>
    );
  }

  const request = found.value;
  const me = profile?.user_id;
  const people = [request.requestedBy, request.decidedBy].filter((id) => id !== null);
  const names = await resolveUserNames(people.filter((id) => id !== me));
  const name = (id: string) => (id === me ? 'You' : (names.get(id) ?? shortId(id)));
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date}, ${time}`;
  };
  const check = guardedSwitchLabel(request.setting, settings.ok ? settings.value.items : []);
  const acts = switchRequestActs(request, me, holder);
  const own = request.status === 'PENDING' && request.requestedBy === me && mayAskSwitchOff(holder);
  const items: DescriptionItem[] = [
    { label: 'Check to turn off', value: check },
    { label: 'Reason', value: request.reason },
    { label: 'Asked by', value: name(request.requestedBy) },
    { label: `Asked on (${timeZone})`, value: at(request.requestedAt) },
    ...(request.decidedBy !== null
      ? [
          {
            label: request.status === 'WITHDRAWN' ? 'Withdrawn by' : 'Decided by',
            value: name(request.decidedBy),
          },
        ]
      : []),
    ...(request.decidedAt !== null
      ? [
          {
            label: `${request.status === 'WITHDRAWN' ? 'Withdrawn' : 'Decided'} on (${timeZone})`,
            value: at(request.decidedAt),
          },
        ]
      : []),
    ...(request.decisionReason !== null
      ? [{ label: 'Rejected because', value: request.decisionReason }]
      : []),
  ];

  return (
    <>
      <RecordHero
        back={back}
        avatar={{ kind: 'icon', icon: <RuleOutlined /> }}
        eyebrow="Administration · Request to turn a check off"
        title={check}
        status={<StatusChip value={request.status} />}
        actions={
          acts.length > 0 ? (
            <SwitchRequestActionsBar
              requestId={request.id}
              check={check}
              acts={acts}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          ) : undefined
        }
        note={own ? 'You asked for this, so somebody else has to decide.' : undefined}
      />
      <SectionCard title="Request">
        <DescriptionList items={items} />
      </SectionCard>
    </>
  );
}
