import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN, instantSchema } from '@/lib/api/wire';
import { AUDIT_ENTITY_TYPES } from './audit-vocabulary';

export interface AuditQuery {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  /** The user an event is about (`subject_user_id`); set by the user record's Audit tab only. */
  subjectUserId?: string;
  action?: string;
  outcome?: string;
  minSeverity?: string;
  branchId?: string;
  actorType?: string;
  /** Text search over action, entity type and reason (`q`): 3–64 characters, needs From. */
  q?: string;
  occurredFrom?: string;
  occurredTo?: string;
  page: number;
  size: number;
}

export const DEFAULT_AUDIT_PAGE_SIZE = 20;

export const AUDIT_OUTCOMES = [
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILURE', label: 'Failure' },
  { value: 'DENIED', label: 'Denied' },
] as const;

/** Lowest first; `min_severity` is "this level and above". */
export const AUDIT_SEVERITIES = [
  { value: 'INFO', label: 'Info and above' },
  { value: 'LOW', label: 'Low and above' },
  { value: 'MEDIUM', label: 'Medium and above' },
  { value: 'HIGH', label: 'High and above' },
  { value: 'CRITICAL', label: 'Critical only' },
] as const;

export const AUDIT_ACTOR_TYPES = [
  { value: 'USER', label: 'Person' },
  { value: 'SYSTEM', label: 'System' },
] as const;

export const AUDIT_SEARCH_MIN = 3;
export const AUDIT_SEARCH_MAX = 64;
export const AUDIT_SEARCH_WINDOW_DAYS = 31;
const DAY_MS = 86_400_000;

export const SEARCH_TOO_SHORT = 'Search needs at least 3 characters.';
export const SEARCH_WINDOW =
  "Text search covers up to 31 days from 'From'. Set From, or narrow the dates.";

/** The inline error a `q` earns (null when it is fine or absent). Mirrors the platform's 400s. */
export function searchError(query: Pick<AuditQuery, 'q' | 'occurredFrom' | 'occurredTo'>) {
  if (!query.q) return null;
  if (query.q.length < AUDIT_SEARCH_MIN) return SEARCH_TOO_SHORT;
  if (!query.occurredFrom) return SEARCH_WINDOW;
  const from = Date.parse(query.occurredFrom);
  const to = query.occurredTo ? Date.parse(query.occurredTo) : Date.now();
  return to - from > AUDIT_SEARCH_WINDOW_DAYS * DAY_MS || to < from ? SEARCH_WINDOW : null;
}

function enumParam(
  params: URLSearchParams,
  name: string,
  options: readonly { value: string }[],
): string | undefined {
  const value = params.get(name);
  return value && options.some((option) => option.value === value) ? value : undefined;
}

function uuidParam(params: URLSearchParams, name: string): string | undefined {
  const value = params.get(name);
  return value && UUID_PATTERN.test(value) ? value : undefined;
}

function instantParam(params: URLSearchParams, name: string): string | undefined {
  const value = params.get(name);
  return value && instantSchema.safeParse(value).success ? value : undefined;
}

/** URL → validated audit query; anything malformed is dropped rather than sent upstream. */
export function parseAuditQuery(params: URLSearchParams): AuditQuery {
  const entityType = params.get('entityType');
  const action = params.get('action')?.trim();

  const query: AuditQuery = parsePaging(params, DEFAULT_AUDIT_PAGE_SIZE);
  if (entityType && AUDIT_ENTITY_TYPES.some((type) => type.value === entityType)) {
    query.entityType = entityType;
  }
  if (action && /^[a-z_]+\.[a-z_]+$/.test(action)) query.action = action;
  const entityId = uuidParam(params, 'entityId');
  if (entityId) query.entityId = entityId;
  const actorId = uuidParam(params, 'actorId');
  if (actorId) query.actorId = actorId;
  const subjectUserId = uuidParam(params, 'subjectUserId');
  if (subjectUserId) query.subjectUserId = subjectUserId;
  const branchId = uuidParam(params, 'branchId');
  if (branchId) query.branchId = branchId;
  const outcome = enumParam(params, 'outcome', AUDIT_OUTCOMES);
  if (outcome) query.outcome = outcome;
  const minSeverity = enumParam(params, 'minSeverity', AUDIT_SEVERITIES);
  if (minSeverity) query.minSeverity = minSeverity;
  const actorType = enumParam(params, 'actorType', AUDIT_ACTOR_TYPES);
  if (actorType) query.actorType = actorType;
  const q = params.get('q')?.trim();
  if (q) query.q = q.slice(0, AUDIT_SEARCH_MAX);
  const occurredFrom = instantParam(params, 'occurredFrom');
  if (occurredFrom) query.occurredFrom = occurredFrom;
  const occurredTo = instantParam(params, 'occurredTo');
  if (occurredTo) query.occurredTo = occurredTo;
  return query;
}

export const TENANT_AUDIT_PATH = '/api/v1/tenant/audit-events';

/** The list's wire path on `base`: the tenant's own log, or one of the platform's (BG-06). */
export function auditApiPath(query: AuditQuery, base: string = TENANT_AUDIT_PATH): string {
  return `${base}${toQueryString({
    entity_type: query.entityType,
    entity_id: query.entityId,
    actor_id: query.actorId,
    subject_user_id: query.subjectUserId,
    action: query.action,
    outcome: query.outcome,
    min_severity: query.minSeverity,
    branch_id: query.branchId,
    actor_type: query.actorType,
    // A search the platform would refuse (400) is held back; the toolbar names why.
    q: searchError(query) ? undefined : query.q,
    occurred_from: query.occurredFrom,
    occurred_to: query.occurredTo,
    page: query.page,
    size: query.size,
  })}`;
}

/**
 * The applied filters as the platform names them for the export (no paging, and no From/To: the
 * export dialog owns the window). Every filter the list gains is added here.
 */
export function auditExportFilters(query: AuditQuery): Record<string, string> {
  const filters: Record<string, string> = {};
  if (query.entityType) filters.entity_type = query.entityType;
  if (query.entityId) filters.entity_id = query.entityId;
  if (query.actorId) filters.actor_id = query.actorId;
  if (query.subjectUserId) filters.subject_user_id = query.subjectUserId;
  if (query.action) filters.action = query.action;
  if (query.outcome) filters.outcome = query.outcome;
  if (query.minSeverity) filters.min_severity = query.minSeverity;
  if (query.branchId) filters.branch_id = query.branchId;
  if (query.actorType) filters.actor_type = query.actorType;
  // The dialog's own window (From required, 31 days at most) is what text search needs here, so
  // only the length rule applies: a search the platform would refuse is not sent.
  if (query.q && query.q.length >= AUDIT_SEARCH_MIN) filters.q = query.q;
  return filters;
}
