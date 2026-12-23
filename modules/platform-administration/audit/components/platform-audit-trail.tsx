import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { can, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import type { ProblemView } from '@/lib/api/problem';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith } from '@/lib/api/query-string';
import { formatInstant, shortId } from '@/lib/format';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { AuditEvent } from '@/modules/administration/audit/audit-contract';
import {
  auditApiPath,
  parseAuditQuery,
  searchError,
} from '@/modules/administration/audit/audit-query';
import { toAuditRows } from '@/modules/administration/audit/audit-rows';
import { actionLabel, entityTypeLabel } from '@/modules/administration/audit/audit-vocabulary';
import {
  AuditEventDrawer,
  type AuditDrawerDetail,
} from '@/modules/administration/audit/components/audit-event-drawer';
import { AuditEventTable } from '@/modules/administration/audit/components/audit-event-table';
import { AuditFilters } from '@/modules/administration/audit/components/audit-filters';
import { getInstitutionBranchIndex } from '@/modules/platform-administration/branches/institution-branch-service';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';
import {
  getPlatformAuditEvent,
  listInstitutionAuditEvents,
  listPlatformAuditEvents,
  resolvePlatformUserNames,
} from '../audit-service';

export type PlatformAuditScope = { kind: 'platform' } | { kind: 'institution'; tenantId: string };

interface PlatformAuditTrailProps {
  scope: PlatformAuditScope;
  /** The page's awaited `searchParams` (`toSearchParams`). */
  params: URLSearchParams;
  /** The page's own pathname, for the links and the past-the-end redirect. */
  path: string;
}

const NOT_SHOWN =
  "Before-and-after values, IP addresses and user agents aren't shown in the platform workspace.";

function drawerFor(
  event: AuditEvent,
  occurred: string,
  names: ReadonlyMap<string, string>,
  branches: ReadonlyMap<string, { name: string; code: string }>,
): AuditDrawerDetail {
  const person = (id: string | null) => (id ? (names.get(id) ?? shortId(id)) : 'System');
  return {
    title: actionLabel(event.action),
    occurred,
    facts: [
      { label: 'Action', value: event.action },
      { label: 'Actor', value: person(event.actorUserId) },
      ...(event.subjectUserId ? [{ label: 'About', value: person(event.subjectUserId) }] : []),
      {
        label: 'Entity',
        value: `${entityTypeLabel(event.entityType)} · ${event.entityId ?? '—'}`,
      },
      {
        label: 'Branch acted on',
        value: event.branchId
          ? (branches.get(event.branchId)?.name ?? shortId(event.branchId))
          : '—',
      },
      { label: 'Outcome', value: humanizeEnum(event.outcome) },
      { label: 'Severity', value: humanizeEnum(event.severity) },
      { label: 'Reason', value: event.reason ?? '—' },
    ],
    before: null,
    after: null,
    metadata: null,
    note: NOT_SHOWN,
  };
}

function prettyJson(value: string | null): string | null {
  if (!value || value === '{}') return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/** The log's card: titled as a tab of an institution's record, bare under the platform page's title. */
function Surface({ scope, children }: { scope: PlatformAuditScope; children: ReactNode }) {
  return scope.kind === 'institution' ? (
    <SectionCard title="Audit">{children}</SectionCard>
  ) : (
    <Paper sx={{ overflow: 'hidden', position: 'relative' }}>{children}</Paper>
  );
}

/** Branches the "Branch acted on" select lists (one page, by name). */
const BRANCH_OPTION_LIMIT = 100;

/**
 * Audit history in the platform workspace (BG-06): the platform organisation's own log, or one
 * institution's, through the platform routes (the tenant ones are 403 here). Names come from the
 * platform user directory and the institution's branches; times are UTC for the platform log and
 * the institution's own zone for its log. A platform list item never carries before/after values,
 * so the drawer says so instead of showing empty blocks.
 */
export async function PlatformAuditTrail({ scope, params, path }: PlatformAuditTrailProps) {
  const query = parseAuditQuery(params);
  const institutionId = scope.kind === 'institution' ? scope.tenantId : null;

  const [events, tenant, selected] = await Promise.all([
    load(
      institutionId
        ? listInstitutionAuditEvents(institutionId, query)
        : listPlatformAuditEvents(query),
    ),
    institutionId ? load(getTenant(institutionId)) : Promise.resolve(null),
    getCurrentContextProfile(),
  ]);
  const holder =
    selected.kind === 'resolved' ? permissionHolder(selected.profile) : { permissions: [] };
  const timeZone = tenant?.ok ? tenant.value.timezone : 'UTC';

  if (!events.ok) {
    return (
      <Surface scope={scope}>
        {events.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={events.problem} />
        )}
      </Surface>
    );
  }

  const redirectPage = lastPageIfPastEnd(events.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(path, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  // An institution's branches name the rows and fill the Branch filter. A failed read leaves both
  // out (short ids; no branch filter) rather than failing the log.
  let branches: ReadonlyMap<string, { name: string; code: string }> = new Map();
  if (institutionId) {
    try {
      branches = (await getInstitutionBranchIndex(institutionId)).names;
    } catch {
      branches = new Map();
    }
  }
  // One page of branches by name; a branch chosen through the URL beyond it stays in the options.
  const sortedBranches = [...branches]
    .map(([value, branch]) => ({ value, label: branch.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const branchOptions =
    institutionId && branches.size > 0 ? sortedBranches.slice(0, BRANCH_OPTION_LIMIT) : undefined;
  if (branchOptions && query.branchId && !branchOptions.some((o) => o.value === query.branchId)) {
    branchOptions.push({
      value: query.branchId,
      label: branches.get(query.branchId)?.name ?? `Branch ${shortId(query.branchId)}`,
    });
  }

  const items = events.value.items;
  const eventId = params.get('event');
  const wanted = eventId && UUID_PATTERN.test(eventId) ? eventId : null;
  const names = await resolvePlatformUserNames([
    ...items.flatMap((event) => [
      ...(event.actorUserId ? [event.actorUserId] : []),
      ...(event.subjectUserId ? [event.subjectUserId] : []),
      ...(event.entityType === 'USER' && event.entityId ? [event.entityId] : []),
    ]),
    ...(query.actorId ? [query.actorId] : []),
  ]);

  const rows = toAuditRows(
    items,
    { names, branches: new Map([...branches].map(([id, b]) => [id, { ...b }])), timeZone },
    {
      detail: (id) => hrefWith(path, params, { event: id }),
      actor: (actorId) => hrefWith(path, params, { actorId, page: null, event: null }),
    },
  );

  let drawer: AuditDrawerDetail | null = null;
  let detailProblem: ProblemView | null = null;
  if (wanted) {
    if (institutionId) {
      // No detail route reads a tenant's event from here: the list item is all there is.
      const event = items.find((candidate) => candidate.id === wanted);
      if (event) {
        const when = formatInstant(event.occurredAt, timeZone);
        drawer = drawerFor(event, `${when.date} · ${when.time} (${timeZone})`, names, branches);
      }
    } else {
      const detail = await load(getPlatformAuditEvent(wanted));
      if (detail.ok) {
        const d = detail.value;
        const when = formatInstant(d.occurredAt, timeZone);
        const actor = d.actorUserId
          ? (names.get(d.actorUserId) ??
            (await resolvePlatformUserNames([d.actorUserId])).get(d.actorUserId) ??
            shortId(d.actorUserId))
          : 'System';
        drawer = {
          title: actionLabel(d.action),
          occurred: `${when.date} · ${when.time} (${timeZone})`,
          facts: [
            { label: 'Action', value: d.action },
            { label: 'Actor', value: actor },
            { label: 'Entity', value: `${entityTypeLabel(d.entityType)} · ${d.entityId ?? '—'}` },
            { label: 'Outcome', value: humanizeEnum(d.outcome) },
            { label: 'Severity', value: humanizeEnum(d.severity) },
            { label: 'Reason', value: d.reason ?? '—' },
            { label: 'Request ID', value: d.requestId ?? '—' },
            { label: 'Correlation ID', value: d.correlationId ?? '—' },
          ],
          before: prettyJson(d.beforeJson),
          after: prettyJson(d.afterJson),
          metadata: prettyJson(d.metadataJson),
        };
      } else {
        // The list stays usable; the failed read is shown beside it, never swallowed.
        detailProblem = detail.problem;
      }
    }
  }

  const total = events.value.page.totalItems;
  const actorChip = query.actorId
    ? {
        label: `Actor: ${names.get(query.actorId) ?? shortId(query.actorId)}`,
        removeParam: 'actorId',
      }
    : null;
  const hasFilters = Boolean(
    query.entityType ??
    query.actorId ??
    query.action ??
    query.outcome ??
    query.minSeverity ??
    query.branchId ??
    query.actorType ??
    query.q ??
    query.occurredFrom ??
    query.occurredTo,
  );

  return (
    <ListNavigationProvider>
      <Surface scope={scope}>
        <AuditFilters
          entityType={query.entityType}
          action={query.action}
          resultLabel={`${total} ${total === 1 ? 'event' : 'events'}`}
          actorChip={actorChip}
          actorSearch={can(holder, 'user.view')}
          actorSearchPath="/api/platform/users"
          actorId={query.actorId}
          timeZone={timeZone}
          branchOptions={branchOptions}
          branchOptionsTruncated={sortedBranches.length > BRANCH_OPTION_LIMIT}
          searchError={searchError(query)}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {detailProblem && <ErrorState problem={detailProblem} />}
          {rows.length === 0 ? (
            <EmptyState
              title="No audit events"
              description={
                hasFilters
                  ? 'No events match these filters.'
                  : scope.kind === 'platform'
                    ? 'Nothing has been recorded in the platform log yet.'
                    : "Nothing has been recorded in this institution's log yet."
              }
            />
          ) : (
            <AuditEventTable key={auditApiPath(query)} rows={rows} timeZone={timeZone} />
          )}
          <TablePaginationBar page={events.value.page} />
        </ListBusyRegion>
      </Surface>
      {drawer && (
        <AuditEventDrawer detail={drawer} closeHref={hrefWith(path, params, { event: null })} />
      )}
    </ListNavigationProvider>
  );
}
