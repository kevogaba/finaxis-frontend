import { requireContext, requirePermission, requireTenantContext } from '../access.mts';
import { pageOf, parseInstantParam, problem, sendJson } from '../http.mts';
import type { Violation } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeConfigurationChange } from '../state.mts';

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_.]{0,127}$/;
const MAXIMUM_SIZE = 100;

/** The controller's bounds (`@Min`/`@Max`): a 400 `validation_failed`, naming each field. */
function invalid(violations: Violation[]): never {
  throw problem(400, 'validation_failed', 'Validation failed.', violations);
}

/** The service's refusals (`InvalidPageRequestException`): a 400 `invalid_parameter`. */
function invalidParameter(field: string, message: string): never {
  throw problem(400, 'invalid_parameter', 'One or more request parameters are invalid.', [
    { field, code: 'invalid_parameter', message },
  ]);
}

/** The paging bounds: `page` at least 0, `size` 1 to 100 (`ConfigurationChangeController`). */
function requirePaging(query: URLSearchParams): void {
  const page = query.get('page') ?? '0';
  const size = query.get('size') ?? '25';
  if (!/^\d+$/.test(page)) invalid([{ field: 'page', code: 'min', message: 'must be at least 0' }]);
  const sizeValue = Number(size);
  if (!/^\d+$/.test(size) || sizeValue < 1 || sizeValue > MAXIMUM_SIZE) {
    invalid([{ field: 'size', code: 'range', message: 'must be between 1 and 100' }]);
  }
}

/**
 * `GET /api/v1/tenant/configuration-changes` (`ConfigurationChangeController`, `ConfigurationChange
 * QueryService`). The order is the platform's: the tenant-only route refuses a platform context
 * first, then `config_change.view` is checked and named (the service's check). The controller's
 * paging bounds come next (400 `validation_failed`). The service then refuses `occurred_to` before
 * `occurred_from` and an `entity_type` that is not an identifier (400 `invalid_parameter`, naming
 * the field). Rows sort by `occurred_at` then `id`, both descending.
 */
function listConfigurationChanges(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, 'config_change.view');
  const { query } = context;
  requirePaging(query);
  const from = parseInstantParam(query, 'occurred_from');
  const to = parseInstantParam(query, 'occurred_to');
  if (from !== undefined && to !== undefined && to < from) {
    invalidParameter('occurred_to', 'Must not be before occurred_from.');
  }
  const entityType = query.get('entity_type');
  if (entityType !== null && !IDENTIFIER.test(entityType)) {
    invalidParameter('entity_type', 'Must be an identifier.');
  }
  const entityId = query.get('entity_id');
  const actorId = query.get('actor_id');
  const matches = (context.state.configurationChanges ?? [])
    .filter(
      (change: FakeConfigurationChange) =>
        change.organisationId === access.organisation.id &&
        (!entityType || change.entityType === entityType) &&
        (!entityId || change.entityId === entityId) &&
        (!actorId || change.actorUserId === actorId) &&
        (from === undefined || Date.parse(change.occurredAt) >= from) &&
        (to === undefined || Date.parse(change.occurredAt) < to),
    )
    .sort(
      (a, b) =>
        Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    )
    .map((change) => ({
      id: change.id,
      occurred_at: change.occurredAt,
      actor_type: change.actorType,
      actor_user_id: change.actorUserId,
      approved_by: change.approvedBy,
      branch_id: change.branchId,
      module: change.module,
      entity_type: change.entityType,
      entity_id: change.entityId,
      table_affected: change.tableAffected,
      column_affected: change.columnAffected,
      change_kind: change.changeKind,
      old_value_json: change.oldValueJson,
      new_value_json: change.newValueJson,
      value_masked: change.valueMasked,
      request_id: change.requestId,
    }));
  sendJson(context.res, 200, pageOf(matches, query));
}

export const configurationChangeRoutes: Route[] = [
  route('GET', '/api/v1/tenant/configuration-changes', listConfigurationChanges),
];
