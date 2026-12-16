import { randomUUID } from 'node:crypto';
import { recordAuditEvent } from '../audit-log.mts';
import {
  requireContext,
  requirePermission,
  requirePlatformContext,
  requireTenantContext,
} from '../access.mts';
import { pageOf, parseInstantParam, problem, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';
import type { FakeAuditEvent } from '../state.mts';
import type { RouteContext } from '../router.mts';

const EXPORT_COLUMNS = [
  'occurred_at',
  'action',
  'outcome',
  'severity',
  'actor_type',
  'actor_user_id',
  'branch_id',
  'subject_user_id',
  'entity_type',
  'entity_id',
  'request_id',
];
const DAY_MS = 86_400_000;
const EXPORT_LIMIT_PER_MINUTE = 5;

/** The platform's formula-injection guard: a cell starting `= + - @` TAB or CR gets a `'` first. */
function csvCell(value: string | null): string {
  if (value === null) return '';
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const SEVERITY_ORDER = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const OUTCOMES = ['SUCCESS', 'FAILURE', 'DENIED'];
const ACTOR_TYPES = ['USER', 'SYSTEM'];

function invalid(field: string, message: string) {
  return problem(400, 'invalid_parameter', 'One or more request parameters are invalid.', [
    { field, code: 'invalid_parameter', message },
  ]);
}

/**
 * The list's filters at platform `213d6a8` (`AuditEventController.list`): a bad enum or a `q`
 * outside 3-64 characters, without `occurred_from`, or over a 31-day window is 400.
 */
function filterAuditEvents(
  events: FakeAuditEvent[],
  organisationId: string,
  query: URLSearchParams,
  from: number | undefined,
  to: number | undefined,
): FakeAuditEvent[] {
  const outcome = query.get('outcome');
  if (outcome && !OUTCOMES.includes(outcome)) throw invalid('outcome', 'unknown outcome');
  const minSeverity = query.get('min_severity');
  if (minSeverity && !SEVERITY_ORDER.includes(minSeverity)) {
    throw invalid('min_severity', 'unknown severity');
  }
  const actorType = query.get('actor_type');
  if (actorType && !ACTOR_TYPES.includes(actorType)) throw invalid('actor_type', 'unknown type');
  const q = query.get('q')?.trim();
  if (q) {
    if (q.length < 3 || q.length > 64) throw invalid('q', 'must be 3 to 64 characters');
    const end = to ?? Date.now();
    if (from === undefined || end < from || end - from > 31 * DAY_MS) {
      throw invalid('q', 'needs occurred_from and a window of at most 31 days');
    }
  }
  const floor = minSeverity ? SEVERITY_ORDER.indexOf(minSeverity) : 0;
  return events.filter(
    (event) =>
      event.organisationId === organisationId &&
      (!query.get('entity_type') || event.entityType === query.get('entity_type')) &&
      (!query.get('entity_id') || event.entityId === query.get('entity_id')) &&
      (!query.get('actor_id') || event.actorUserId === query.get('actor_id')) &&
      (!query.get('subject_user_id') || event.subjectUserId === query.get('subject_user_id')) &&
      (!query.get('action') || event.action === query.get('action')) &&
      (!outcome || event.outcome === outcome) &&
      SEVERITY_ORDER.indexOf(event.severity) >= floor &&
      (!query.get('branch_id') || event.branchId === query.get('branch_id')) &&
      (!actorType || event.actorType === actorType) &&
      (!q ||
        [event.action, event.entityType, event.reason ?? ''].some((text) =>
          text.toLowerCase().includes(q.toLowerCase()),
        )) &&
      (from === undefined || Date.parse(event.occurredAt) >= from) &&
      (to === undefined || Date.parse(event.occurredAt) <= to),
  );
}

/** A list item's wire shape (canonical names plus the deprecated aliases, platform #183). A platform
 * list item nulls the values it never returns (BG-06, owner ruling). */
function summaryWire(event: FakeAuditEvent) {
  return {
    id: event.id,
    occurred_at: event.occurredAt,
    actor_type: event.actorType,
    actor_user_id: event.actorUserId,
    subject_user_id: event.subjectUserId ?? null,
    // The deprecated aliases still ship beside the canonical names (platform #183).
    actor_id: event.actorUserId,
    branch_id: event.branchId,
    event_type: event.action,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId,
    resource_type: event.entityType,
    resource_id: event.entityId,
    outcome: event.outcome,
    severity: event.severity,
    reason: event.reason,
  };
}

/** The platform's three read routes at `213d6a8` (`PlatformAuditEventController`): `audit.view` in
 * the platform organisation first, then the tenant search's filters, except `actor_subject` (400). */
function platformList(events: FakeAuditEvent[], organisationId: string, context: RouteContext) {
  const { query } = context;
  if (query.has('actor_subject')) throw invalid('actor_subject', 'not supported here');
  const from = parseInstantParam(query, 'occurred_from');
  const to = parseInstantParam(query, 'occurred_to');
  const matches = filterAuditEvents(events, organisationId, query, from, to)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .map((event) => summaryWire(event));
  sendJson(context.res, 200, pageOf(matches, query));
}

export const auditRoutes: Route[] = [
  // Before `/:event_id`, which would read "export" as an id. Mirrors AuditEventController.export
  // at platform `5f7daa3`: permission first (named), then the window, then the cap, then the
  // 5-a-minute limit; the file is `text/csv` with the request's UTC date in its name.
  route('GET', '/api/v1/tenant/audit-events/export', (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    requirePermission(access, 'audit.export');
    const { query, state } = context;
    const from = parseInstantParam(query, 'occurred_from');
    const to = parseInstantParam(query, 'occurred_to');
    const now = Date.now();
    const end = Math.min(to ?? now, now);
    if (from === undefined || from > end || end - from > 31 * DAY_MS) {
      throw problem(400, 'invalid_parameter', 'One or more request parameters are invalid.', [
        { field: 'occurred_from', code: 'invalid_parameter', message: 'must be within 31 days' },
      ]);
    }
    const matches = filterAuditEvents(
      state.auditEvents,
      access.organisation.id,
      query,
      from,
      end,
    ).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
    if (matches.length > (state.auditExportCap ?? 10_000)) {
      throw problem(
        400,
        'audit.export_too_large',
        'Too many events match; narrow the window or add filters.',
      );
    }
    const recent = (state.auditExportTimes ?? []).filter((time) => now - time < 60_000);
    if (recent.length >= EXPORT_LIMIT_PER_MINUTE) {
      throw problem(429, 'rate_limit_exceeded', 'Too many requests.');
    }
    state.auditExportTimes = [...recent, now];
    recordAuditEvent(state, access, {
      entityType: 'AUDIT_EVENT',
      entityId: null,
      action: 'audit.export',
      reason: null,
      severity: 'HIGH',
    });
    const rows = matches.map((event) =>
      [
        event.occurredAt,
        event.action,
        event.outcome,
        event.severity,
        event.actorType,
        event.actorUserId,
        event.branchId,
        event.subjectUserId ?? null,
        event.entityType,
        event.entityId,
        `req-${event.id.slice(-4)}`,
      ]
        .map(csvCell)
        .join(','),
    );
    const day = new Date(now).toISOString().slice(8, 10);
    const month = new Date(now).toISOString().slice(5, 7);
    const year = new Date(now).toISOString().slice(0, 4);
    context.res.writeHead(200, {
      'Content-Type': 'text/csv; charset=UTF-8',
      'Content-Disposition': `attachment; filename="audit-events-${day}-${month}-${year}.csv"`,
      'Cache-Control': 'no-store',
      'X-Request-Id': randomUUID(),
    });
    context.res.end(`${[EXPORT_COLUMNS.join(','), ...rows].join('\r\n')}\r\n`);
  }),

  route('GET', '/api/v1/tenant/audit-events', (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    requirePermission(access, 'audit.view');
    const { query } = context;
    const from = parseInstantParam(query, 'occurred_from');
    const to = parseInstantParam(query, 'occurred_to');
    const matches = filterAuditEvents(
      context.state.auditEvents,
      access.organisation.id,
      query,
      from,
      to,
    )
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .map((event) => summaryWire(event));
    sendJson(context.res, 200, pageOf(matches, query));
  }),

  route('GET', '/api/v1/platform/audit-events', (context) => {
    const access = requireContext(context);
    requirePlatformContext(access);
    requirePermission(access, 'audit.view');
    platformList(context.state.auditEvents, access.organisation.id, context);
  }),

  route('GET', '/api/v1/platform/audit-events/:event_id', (context) => {
    const access = requireContext(context);
    requirePlatformContext(access);
    requirePermission(access, 'audit.view');
    const event = context.state.auditEvents.find(
      (candidate) =>
        candidate.id === context.params.event_id &&
        candidate.organisationId === access.organisation.id,
    );
    if (!event) throw problem(404, 'audit_event_not_found', 'Audit event not found.');
    sendJson(context.res, 200, {
      ...summaryWire(event),
      organisation_id: event.organisationId,
      actor_external_subject: null,
      ip_address: null,
      user_agent: null,
      correlation_id: `corr-${event.id.slice(-4)}`,
      request_id: `req-${event.id.slice(-4)}`,
      before_json: event.beforeJson,
      after_json: event.afterJson,
      metadata_json: event.metadataJson,
    });
  }),

  // An unknown institution answers an empty page, not 404 (BG-06).
  route('GET', '/api/v1/platform/tenants/:tenant_id/audit-events', (context) => {
    const access = requireContext(context);
    requirePlatformContext(access);
    requirePermission(access, 'audit.view');
    platformList(context.state.auditEvents, context.params.tenant_id ?? '', context);
  }),

  route('GET', '/api/v1/tenant/audit-events/:event_id', (context) => {
    const access = requireContext(context);
    requireTenantContext(access);
    requirePermission(access, 'audit.view');
    const event = context.state.auditEvents.find(
      (candidate) =>
        candidate.id === context.params.event_id &&
        candidate.organisationId === access.organisation.id,
    );
    if (!event) {
      throw problem(404, 'audit_event_not_found', 'Audit event not found.');
    }
    sendJson(context.res, 200, {
      id: event.id,
      organisation_id: event.organisationId,
      occurred_at: event.occurredAt,
      actor_user_id: event.actorUserId,
      subject_user_id: event.subjectUserId ?? null,
      actor_external_subject: event.actorUserId ? 'e2e-keycloak-subject' : null,
      actor_type: event.actorType,
      branch_id: event.branchId,
      event_type: event.action,
      entity_type: event.entityType,
      entity_id: event.entityId,
      action: event.action,
      outcome: event.outcome,
      severity: event.severity,
      ip_address: null,
      user_agent: 'Mozilla/5.0 (fake)',
      correlation_id: `corr-${event.id.slice(-4)}`,
      request_id: `req-${event.id.slice(-4)}`,
      before_json: event.beforeJson,
      after_json: event.afterJson,
      metadata_json: event.metadataJson,
      reason: event.reason,
    });
  }),
];
