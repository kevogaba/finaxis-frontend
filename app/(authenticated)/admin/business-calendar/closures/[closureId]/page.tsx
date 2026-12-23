import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatInstant, shortId, formatBusinessDate } from '@/lib/format';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { BusinessCalendarDecisionActions } from '@/modules/administration/business-calendar/components/business-calendar-decision-actions';
import { openClosureDecisions } from '@/modules/administration/business-calendar/business-calendar-decision-rules';
import { getClosure } from '@/modules/administration/business-calendar/business-calendar-service';
import {
  branchStatusOf,
  CALENDAR_VIEW,
  recordDescription,
  scopeLabel,
} from '@/modules/administration/business-calendar/business-calendar-rules';

export const metadata: Metadata = { title: 'Business calendar closure' };

interface ClosurePageProps {
  params: Promise<{ closureId: string }>;
}

export default async function ClosurePage({ params }: ClosurePageProps) {
  const { closureId } = await params;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Administration · Business calendar closure"
      title="Business calendar closure"
    />
  );

  // No read for a holder of the view nowhere: the nav hides this page, and a direct visit gets the
  // inline state, as the list does.
  if (!canAnywhere(holder, CALENDAR_VIEW)) {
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
    load(getClosure(closureId)),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    const { problem } = result;
    return (
      <>
        {header}
        <Paper>
          {problem.code === 'forbidden' ? (
            // The platform answers the same 403 for an unknown closure and one the caller may not
            // see, so the page says nothing more than that (a closure is not an oracle).
            <ForbiddenState />
          ) : problem.code === 'resource_not_found' ? (
            <EmptyState
              title="Closure not found"
              description="No closure has this id in your institution."
            />
          ) : (
            <ErrorState problem={problem} />
          )}
        </Paper>
      </>
    );
  }

  const closure = result.value;
  const [branches, names, businessDate] = await Promise.all([
    getBranchIndex(),
    resolveUserNames(
      [closure.proposedBy, closure.decidedBy, closure.cancelledBy].filter(
        (id): id is string => id !== null,
      ),
    ),
    load(getBusinessDate()),
  ]);
  const branchNames = new Map([...branches].map(([id, entry]) => [id, entry.name] as const));
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const person = (id: string | null) => (id === null ? '—' : (names.get(id) ?? shortId(id)));

  const decided = closure.decidedBy !== null;
  const cancelled = closure.cancelledBy !== null;
  const items: DescriptionItem[] = [
    { label: 'Scope', value: scopeLabel(closure.branchId, branchNames) },
    { label: 'Closure date', value: formatBusinessDate(closure.closureDate, 'short') },
    { label: 'Reason', value: closure.reason },
    { label: 'Status', value: <StatusChip value={closure.status} /> },
    { label: 'Proposed by', value: person(closure.proposedBy) },
    { label: `Proposed (${timeZone})`, value: at(closure.proposedAt) },
    ...(decided
      ? [
          { label: 'Decided by', value: person(closure.decidedBy) },
          {
            label: `Decided (${timeZone})`,
            value: closure.decidedAt === null ? '—' : at(closure.decidedAt),
          },
        ]
      : []),
    ...(closure.decisionReason === null
      ? []
      : [{ label: 'Decision reason', value: closure.decisionReason }]),
    ...(cancelled
      ? [
          { label: 'Cancelled by', value: person(closure.cancelledBy) },
          {
            label: 'Cancelled',
            value: closure.cancelledAt === null ? '—' : at(closure.cancelledAt),
          },
        ]
      : []),
    ...(closure.cancellationReason === null
      ? []
      : [{ label: 'Cancellation reason', value: closure.cancellationReason }]),
    { label: 'Closure ID', value: <CopyIdButton value={closure.id} label="Closure ID" /> },
  ];

  // The decisions the caller may take. The branch's status comes from the index; a branch it does
  // not name counts only tenant-wide, which the platform's own check also applies.
  const branchEntry = closure.branchId === null ? undefined : branches.get(closure.branchId);
  const { decisions, note } = openClosureDecisions({
    status: closure.status,
    closureDate: closure.closureDate,
    branch:
      closure.branchId === null
        ? null
        : { id: closure.branchId, status: branchStatusOf(branchEntry?.status ?? null) },
    proposedBy: closure.proposedBy,
    callerId: resolved?.profile.user_id ?? '',
    holder,
    businessDate: businessDate.ok ? businessDate.value.date : null,
  });

  const title = `Closure on ${formatBusinessDate(closure.closureDate, 'short')}`;

  return (
    <>
      <RecordHero
        back={{ href: '/admin/business-calendar', label: 'Back to business calendar' }}
        avatar={{ kind: 'icon', icon: <EventBusyOutlined /> }}
        eyebrow="Administration · Business calendar closure"
        title={title}
        subtitle={scopeLabel(closure.branchId, branchNames)}
        status={<StatusChip value={closure.status} />}
        actions={
          decisions.length > 0 ? (
            <BusinessCalendarDecisionActions
              closureId={closure.id}
              subject={title}
              decisions={decisions}
              contextOrganisationId={resolved?.context.organization.id}
            />
          ) : undefined
        }
        note={note ?? undefined}
      />
      <SectionCard title="Details" description={recordDescription(closure.status)}>
        <DescriptionList items={items} />
      </SectionCard>
    </>
  );
}
