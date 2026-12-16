import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import type { ProblemView } from '@/lib/api/problem';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatInstant, shortId } from '@/lib/format';
import { toSearchParams } from '@/lib/api/query-string';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { actionLabel, entityTypeLabel } from '@/modules/administration/audit/audit-vocabulary';
import {
  auditApiPath,
  auditExportFilters,
  parseAuditQuery,
  searchError,
} from '@/modules/administration/audit/audit-query';
import {
  auditEntityName,
  auditUserIds,
  toAuditRows,
} from '@/modules/administration/audit/audit-rows';
import { getAuditEvent, listAuditEvents } from '@/modules/administration/audit/audit-service';
import {
  AuditEventDrawer,
  type AuditDrawerDetail,
} from '@/modules/administration/audit/components/audit-event-drawer';
import { AuditExportDialog } from '@/modules/administration/audit/components/audit-export-dialog';
import { AuditEventTable } from '@/modules/administration/audit/components/audit-event-table';
import { AuditFilters } from '@/modules/administration/audit/components/audit-filters';
import { UUID_PATTERN } from '@/lib/api/wire';

export const metadata: Metadata = { title: 'Audit trail' };

interface AuditPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function hrefWith(params: URLSearchParams, changes: Record<string, string | null>): string {
  const next = new URLSearchParams(params);
  Object.entries(changes).forEach(([key, value]) => {
    if (value === null) next.delete(key);
    else next.set(key, value);
  });
  const query = next.toString();
  return query ? `/admin/audit?${query}` : '/admin/audit';
}

function prettyJson(value: string | null): string | null {
  if (!value) return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/** Branches the "Branch acted on" select lists (one page, by name). */
const BRANCH_OPTION_LIMIT = 100;

export default async function AuditTrailPage({ searchParams }: AuditPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseAuditQuery(params);
  const eventId = params.get('event');

  // No page-level session check: every read below goes through apiGet -> backendApi ->
  // getKeycloakAccessToken, which throws BackendApiError(401) without a Better Auth session, and
  // load() sends that to /login. The (authenticated) layout validates the session too.
  const [events, timeZone, branches, selected] = await Promise.all([
    load(listAuditEvents(query)),
    getOrganisationTimeZone(),
    getBranchIndex(),
    getCurrentContextProfile(),
  ]);
  // The Actor search reads /tenant/users, which needs user.view tenant-wide (BG-33).
  const holder =
    selected.kind === 'resolved' ? permissionHolder(selected.profile) : { permissions: [] };

  const header = (
    <PageHeader
      eyebrow="Administration"
      title="Audit trail"
      description="Search traceable administrative events by entity, action, actor, outcome, severity, branch, text or date."
    />
  );

  if (!events.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={events.problem} />
        </Paper>
      </>
    );
  }

  // Outside load(): a page past the end (e.g. a bookmarked ?page=5 after the result set shrank)
  // would otherwise show a contradictory empty state next to pagination that still offers a
  // "previous page", and MUI logs an out-of-range TablePagination warning.
  const redirectPage = lastPageIfPastEnd(events.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const userIds = [
    ...auditUserIds(events.value.items),
    ...(query.actorId ? [query.actorId] : []),
    ...(query.subjectUserId ? [query.subjectUserId] : []),
    ...(query.entityId && query.entityType === 'USER' ? [query.entityId] : []),
  ];
  const names = await resolveUserNames(userIds);
  const lookups = { names, branches, timeZone };

  const rows = toAuditRows(events.value.items, lookups, {
    detail: (eventId) => hrefWith(params, { event: eventId }),
    actor: (actorId) => hrefWith(params, { actorId, page: null, event: null }),
  });

  // A failed detail load renders inline between the toolbar and the table; the list stays
  // usable, and the failure is never swallowed silently (never notFound(), which would replace
  // the whole list because of one bad query param).
  // ponytail: known ceiling — the `event` param stays in the URL until the user opens another
  // event, filters by an actor, or clears filters.
  let drawer: AuditDrawerDetail | null = null;
  let detailProblem: ProblemView | null = null;
  if (eventId && UUID_PATTERN.test(eventId)) {
    const detail = await load(getAuditEvent(eventId));
    if (detail.ok) {
      const d = detail.value;
      const when = formatInstant(d.occurredAt, timeZone);
      const actor = d.actorUserId
        ? ((await resolveUserNames([d.actorUserId])).get(d.actorUserId) ?? d.actorUserId)
        : 'System';
      drawer = {
        title: actionLabel(d.action),
        occurred: `${when.date} · ${when.time} (${timeZone})`,
        facts: [
          { label: 'Action', value: d.action },
          {
            label: 'Actor',
            value: d.actorExternalSubject ? `${actor} (${d.actorExternalSubject})` : actor,
          },
          { label: 'Entity', value: `${entityTypeLabel(d.entityType)} · ${d.entityId ?? '—'}` },
          {
            label: 'Branch',
            value: d.branchId ? (branches.get(d.branchId)?.name ?? d.branchId) : '—',
          },
          { label: 'Outcome', value: humanizeEnum(d.outcome) },
          { label: 'Severity', value: humanizeEnum(d.severity) },
          { label: 'Reason', value: d.reason ?? '—' },
          { label: 'Request ID', value: d.requestId ?? '—' },
          { label: 'Correlation ID', value: d.correlationId ?? '—' },
          { label: 'User agent', value: d.userAgent ?? '—' },
        ],
        before: prettyJson(d.beforeJson),
        after: prettyJson(d.afterJson),
        metadata: prettyJson(d.metadataJson === '{}' ? null : d.metadataJson),
      };
    } else {
      detailProblem = detail.problem;
    }
  }

  // The picker holds one page of branches by name. A branch chosen through the URL beyond it stays
  // in the options (by its name, or a short id), so the toolbar shows the real selection.
  const sortedBranches = [...branches]
    .map(([value, branch]) => ({ value, label: branch.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const branchOptions = sortedBranches.slice(0, BRANCH_OPTION_LIMIT);
  if (query.branchId && !branchOptions.some((option) => option.value === query.branchId)) {
    branchOptions.push({
      value: query.branchId,
      label: branches.get(query.branchId)?.name ?? `Branch ${shortId(query.branchId)}`,
    });
  }
  const branchesTruncated = sortedBranches.length > BRANCH_OPTION_LIMIT;
  const total = events.value.page.totalItems;
  const actorChip = query.actorId
    ? {
        label: `Actor: ${names.get(query.actorId) ?? shortId(query.actorId)}`,
        removeParam: 'actorId',
      }
    : null;
  const subjectChip = query.subjectUserId
    ? {
        label: `About: ${names.get(query.subjectUserId) ?? shortId(query.subjectUserId)}`,
        removeParam: 'subjectUserId',
      }
    : null;
  const entityChip = query.entityId
    ? {
        label: `Entity: ${query.entityType ? entityTypeLabel(query.entityType) : 'Unknown'} · ${auditEntityName(
          query.entityType ?? '',
          query.entityId,
          lookups,
        )}`,
        removeParam: 'entityId',
      }
    : null;
  const hasFilters = Boolean(
    query.entityType ??
    query.entityId ??
    query.actorId ??
    query.subjectUserId ??
    query.action ??
    query.outcome ??
    query.minSeverity ??
    query.branchId ??
    query.actorType ??
    query.q ??
    query.occurredFrom ??
    query.occurredTo,
  );

  // The export needs `audit.export` and its view, tenant-wide (the platform names the first missing
  // code); it exports the applied filters, which the dialog restates in words.
  const filterSummary = [
    query.entityType ? `Entity type: ${entityTypeLabel(query.entityType)}` : null,
    query.action ? `Action: ${actionLabel(query.action)}` : null,
    query.outcome ? `Outcome: ${humanizeEnum(query.outcome)}` : null,
    query.minSeverity ? `Severity: ${humanizeEnum(query.minSeverity)} and above` : null,
    query.branchId
      ? `Branch: ${branches.get(query.branchId)?.name ?? shortId(query.branchId)}`
      : null,
    query.actorType ? `Done by: ${humanizeEnum(query.actorType)}` : null,
    query.q ? `Text: ${query.q}` : null,
    actorChip?.label ?? null,
    subjectChip?.label ?? null,
    entityChip?.label ?? null,
  ].filter((entry): entry is string => entry !== null);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit trail"
        description="Search traceable administrative events by entity, action, actor, outcome, severity, branch, text or date."
        actions={
          canAllTenantWide(holder, withViews(['audit.export'])) ? (
            <AuditExportDialog
              filters={auditExportFilters(query)}
              filterSummary={filterSummary}
              occurredFrom={query.occurredFrom}
              occurredTo={query.occurredTo}
            />
          ) : undefined
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <AuditFilters
            entityType={query.entityType}
            action={query.action}
            resultLabel={`${total} ${total === 1 ? 'event' : 'events'}`}
            actorChip={actorChip}
            subjectChip={subjectChip}
            entityChip={entityChip}
            actorSearch={canTenantWide(holder, 'user.view')}
            actorId={query.actorId}
            timeZone={timeZone}
            branchOptions={branchOptions}
            branchOptionsTruncated={branchesTruncated}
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
                    : 'No administrative events have been recorded yet.'
                }
              />
            ) : (
              <AuditEventTable key={auditApiPath(query)} rows={rows} timeZone={timeZone} />
            )}
            <TablePaginationBar page={events.value.page} />
          </ListBusyRegion>
        </Paper>
        {drawer && (
          <AuditEventDrawer detail={drawer} closeHref={hrefWith(params, { event: null })} />
        )}
      </ListNavigationProvider>
    </>
  );
}
