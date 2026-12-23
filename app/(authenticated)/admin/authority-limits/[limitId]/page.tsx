import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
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
import { getOrganisationTimeZone, getRoleIndex, resolveUserNames } from '@/lib/api/lookups';
import { formatInstant, formatBusinessDate } from '@/lib/format';
import {
  ACT_LABELS,
  endLabel,
  formatLimitAmount,
  SUBJECT_TYPE_LABELS,
  subjectLabel,
} from '@/modules/administration/authority-limits/authority-limit-rules';
import { AuthorityLimitDecisionActions } from '@/modules/administration/authority-limits/components/authority-limit-decision-actions';
import { openLimitDecisions } from '@/modules/administration/authority-limits/authority-limit-decision-rules';
import { getAuthorityLimit } from '@/modules/administration/authority-limits/authority-limit-service';
import { holdsRole } from '@/modules/administration/roles/role-service';
import { treatAsHeld, type HeldRole } from '@/modules/administration/roles/role-rules';

export const metadata: Metadata = { title: 'Authority limit' };

interface AuthorityLimitPageProps {
  params: Promise<{ limitId: string }>;
}

/** The caller's ACTIVE holding of a role, as the self rule reads it: null when it can't be read. */
async function roleHeldState(roleId: string, callerId: string): Promise<HeldRole> {
  const held = await holdsRole(roleId, callerId);
  if (held === null) return 'unknown';
  return held ? 'held' : 'not-held';
}

export default async function AuthorityLimitPage({ params }: AuthorityLimitPageProps) {
  const { limitId } = await params;
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = <PageHeader eyebrow="Administration · Authority limit" title="Authority limit" />;

  // No read for a holder without the view: the nav hides this page, and a direct visit gets the
  // inline state, as the list does.
  if (!canTenantWide(holder, 'authority_limit.view')) {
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
    load(getAuthorityLimit(limitId)),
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
              title="Authority limit not found"
              description="No authority limit has this id in your institution."
            />
          ) : (
            <ErrorState problem={problem} />
          )}
        </Paper>
      </>
    );
  }

  const limit = result.value;
  const [roleIndex, userNames] = await Promise.all([
    getRoleIndex(),
    resolveUserNames(
      [limit.proposedBy, limit.decidedBy, limit.userId].filter((id): id is string => id !== null),
    ),
  ]);
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const subjectId = limit.roleId ?? limit.userId ?? '';
  const subjectName =
    limit.subjectType === 'ROLE'
      ? subjectLabel(roleIndex.get(subjectId)?.name ?? null, subjectId)
      : subjectLabel(userNames.get(subjectId) ?? null, subjectId);

  const items: DescriptionItem[] = [
    { label: 'Subject', value: `${SUBJECT_TYPE_LABELS[limit.subjectType]}: ${subjectName}` },
    { label: 'Act', value: ACT_LABELS[limit.operationClass] },
    { label: 'Maximum amount', value: formatLimitAmount(limit.maxAmount, limit.currencyCode) },
    { label: 'Currency', value: limit.currencyCode },
    { label: 'In force from', value: formatBusinessDate(limit.effectiveFrom, 'short') },
    { label: 'In force to', value: endLabel(limit.effectiveTo) },
    { label: 'Status', value: <StatusChip value={limit.status} /> },
    {
      label: 'Proposed by',
      value: subjectLabel(userNames.get(limit.proposedBy) ?? null, limit.proposedBy),
    },
    { label: `Proposed (${timeZone})`, value: at(limit.proposedAt) },
    {
      label: 'Decided by',
      value:
        limit.decidedBy === null
          ? '—'
          : subjectLabel(userNames.get(limit.decidedBy) ?? null, limit.decidedBy),
    },
    {
      label: `Decided (${timeZone})`,
      value: limit.decidedAt === null ? '—' : at(limit.decidedAt),
    },
    { label: 'Decision reason', value: limit.decisionReason ?? '—' },
    { label: 'Limit ID', value: <CopyIdButton value={limit.id} label="Authority limit ID" /> },
  ];

  // The decisions the caller may take (ADR 0060 K and L). The self rule's read, a role's ACTIVE
  // holder, is made only where the caller could approve at all, so a read-only visitor pays nothing.
  const callerId = selected.kind === 'resolved' ? selected.profile.user_id : '';
  const canDecide = limit.status === 'PENDING' && canTenantWide(holder, 'authority_limit.approve');
  // An unknown holding counts as held for a caller without user.assign_self (the role record's rule,
  // treatAsHeld): the self rule then blocks the approval rather than let it through unchecked.
  const subjectIsCaller = !canDecide
    ? false
    : limit.subjectType === 'USER'
      ? limit.userId === callerId
      : limit.roleId !== null && treatAsHeld(await roleHeldState(limit.roleId, callerId), holder);
  const { decisions, note } = openLimitDecisions({
    status: limit.status,
    proposedBy: limit.proposedBy,
    callerId,
    subjectIsCaller,
    holder,
  });

  return (
    <>
      <RecordHero
        back={{ href: '/admin/authority-limits', label: 'Back to authority limits' }}
        avatar={{ kind: 'icon', icon: <GavelOutlined /> }}
        eyebrow="Administration · Authority limit"
        title={subjectName}
        subtitle={`${ACT_LABELS[limit.operationClass]} · up to ${formatLimitAmount(limit.maxAmount, limit.currencyCode)}`}
        status={<StatusChip value={limit.status} />}
        actions={
          decisions.length > 0 ? (
            <AuthorityLimitDecisionActions
              limitId={limit.id}
              subject={subjectName}
              decisions={decisions}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          ) : undefined
        }
        note={note ?? undefined}
      />
      <SectionCard title="Details" description="Set by a tenant administrator.">
        <DescriptionList items={items} />
      </SectionCard>
    </>
  );
}
