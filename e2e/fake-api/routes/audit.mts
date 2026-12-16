import { randomUUID } from 'node:crypto';
import { recordAuditEvent } from '../audit-log.mts';
import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import { pageOf, parseInstantParam, problem, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route } from '../router.mts';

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
    const matches = state.auditEvents
      .filter(
        (event) =>
          event.organisationId === access.organisation.id &&
          (!query.get('entity_type') || event.entityType === query.get('entity_type')) &&
          (!query.get('entity_id') || event.entityId === query.get('entity_id')) &&
          (!query.get('actor_id') || event.actorUserId === query.get('actor_id')) &&
          (!query.get('action') || event.action === query.get('action')) &&
          Date.parse(event.occurredAt) >= from &&
          Date.parse(event.occurredAt) <= end,
      )
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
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
        null,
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
    const matches = context.state.auditEvents
      .filter(
        (event) =>
          event.organisationId === access.organisation.id &&
          (!query.get('entity_type') || event.entityType === query.get('entity_type')) &&
          (!query.get('entity_id') || event.entityId === query.get('entity_id')) &&
          (!query.get('actor_id') || event.actorUserId === query.get('actor_id')) &&
          (!query.get('action') || event.action === query.get('action')) &&
          (from === undefined || Date.parse(event.occurredAt) >= from) &&
          (to === undefined || Date.parse(event.occurredAt) <= to),
      )
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .map((event) => ({
        id: event.id,
        occurred_at: event.occurredAt,
        actor_type: event.actorType,
        actor_id: event.actorUserId,
        branch_id: event.branchId,
        action: event.action,
        resource_type: event.entityType,
        resource_id: event.entityId,
        outcome: event.outcome,
        severity: event.severity,
        reason: event.reason,
      }));
    sendJson(context.res, 200, pageOf(matches, query));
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
      actor_external_subject: event.actorUserId ? 'e2e-keycloak-subject' : null,
      actor_type: event.actorType,
      branch_id: event.branchId,
      event_type: event.entityType,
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
