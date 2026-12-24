import {
  PLATFORM_ORGANISATION_ID,
  requireAuthority,
  requireContext,
  requirePermission,
  requirePlatformContext,
} from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDataKey, FakeOrganisation, RunState } from '../state.mts';

/**
 * An institution's data-key versions on the platform (#505, ADR 0060 W6; `docs/api/foundation-api.md`,
 * "Tenant Data Keys (Platform)"): the list, the rotation, the destroy of a retired version and the KEK
 * re-wrap.
 *
 * The order of checks mirrors the platform's controller and service:
 *
 * - A path id that is not a UUID is refused before the gate (Spring binds the path first): 400
 *   `invalid_parameter`.
 * - A rotation body is bound and validated before the gate (`@Valid`): 400 `validation_failed` for a
 *   reason that is missing, blank or over 500 UTF-16 units.
 * - The route's own authority (`@PreAuthorize`): 403 `forbidden` without a name.
 * - A list's page and size: 400 `invalid_parameter`, before the platform context.
 * - The platform context (`platform_context_required` for a tenant).
 * - The permission, named (the mutation's code first, then its view).
 * - The reserved platform organisation: 409 `lifecycle.platform_organisation_protected`.
 * - The tenant: 404 `resource_not_found` when it does not exist.
 * - Rotation only: the tenant's status (`data_keys.tenant_not_eligible`), then its active version
 *   (`data_keys.no_active_key`).
 * - Destroy only: the version (404 `data_keys.version_not_found`), that it is DECRYPT_ONLY
 *   (`data_keys.version_not_retired`), then that nothing is under it (`data_keys.ciphertext_remains`).
 *   It has no tenant-status check.
 * - The re-wrap names no tenant, and takes at most one batch of the live keys under another KEK.
 *
 * Timestamps are fixed, so a run never depends on the wall clock.
 */

/** The fixed instant a rotation activates its new version (a fixed fixture time, never the clock). */
export const ROTATED_AT = '2026-12-22T09:00:00.000Z';
/** The fixed instant a seeded key was activated. */
const SEEDED_AT = '2026-07-01T08:00:00.000Z';
const VIEW = 'tenant_data_key.view';
const ROTATE = 'tenant_data_key.rotate';
const ALGORITHM = 'AES-256-GCM';
const KEK = 'config:local1';
const REWRAP_BATCH = 500;
const REASON_MAX = 500;
const ELIGIBLE = ['PROVISIONING', 'ACTIVE', 'SUSPENDED', 'DEPROVISIONING'];
/** Ciphertexts a seeded key still protects, so the column is not zero in a fresh run. */
const SEEDED_CIPHERTEXTS = 1204;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The wire shape (`TenantDataKeyResponse`): instants as stored, no key material. */
function wireKey(key: FakeDataKey) {
  return {
    version: key.version,
    status: key.status,
    algorithm: key.algorithm,
    kek_reference: key.kekReference,
    activated_at: key.activatedAt,
    retired_at: key.retiredAt,
    destroyed_at: key.destroyedAt,
    ciphertext_count: key.ciphertextCount,
  };
}

/**
 * The run's keys, seeded on first use: version 1, ACTIVE, for each institution in a status that
 * holds data. A draft or a pending institution has no key yet (one is created at approval).
 */
function keysOf(state: RunState): FakeDataKey[] {
  state.dataKeys ??= state.organisations.flatMap((tenant) =>
    tenant.id !== PLATFORM_ORGANISATION_ID && ELIGIBLE.includes(tenant.status)
      ? [
          {
            organisationId: tenant.id,
            version: 1,
            status: 'ACTIVE' as const,
            algorithm: ALGORITHM,
            kekReference: KEK,
            activatedAt: SEEDED_AT,
            retiredAt: null,
            destroyedAt: null,
            ciphertextCount: SEEDED_CIPHERTEXTS,
          },
        ]
      : [],
  );
  return state.dataKeys;
}

/** The institution a key route names: the platform organisation is refused, then a missing tenant. */
function institutionOf(context: RouteContext): FakeOrganisation {
  const tenantId = context.params.tenant_id ?? '';
  if (tenantId === PLATFORM_ORGANISATION_ID) {
    throw problem(
      409,
      'lifecycle.platform_organisation_protected',
      'The platform organisation is protected.',
    );
  }
  const tenant = context.state.organisations.find((candidate) => candidate.id === tenantId);
  if (!tenant) throw problem(404, 'resource_not_found', 'Resource not found.');
  return tenant;
}

/** A page's zero-based number and size (`invalid_parameter` outside their bounds). */
function pagingOf(context: RouteContext): { page: number; size: number } {
  const page = context.query.get('page') ?? '0';
  const size = context.query.get('size') ?? '25';
  const number = Number(page);
  const count = Number(size);
  if (!/^\d+$/.test(page) || !/^\d+$/.test(size) || number < 0 || count < 1 || count > 100) {
    throw problem(400, 'invalid_parameter', 'The page or size is outside its bounds.');
  }
  return { page: number, size: count };
}

/** The reason a key action records: not blank, and at most 500 UTF-16 units (the DTO's bound). */
function keyReason(raw: unknown): string {
  const body = objectBody(raw ?? {}, ['reason']);
  const reason = body.reason;
  if (typeof reason !== 'string' || reason.trim() === '') {
    throw problem(400, 'validation_failed', 'Validation failed.', [
      { field: 'reason', code: 'NotBlank', message: 'must not be blank' },
    ]);
  }
  if (reason.length > REASON_MAX) {
    throw problem(400, 'validation_failed', 'Validation failed.', [
      { field: 'reason', code: 'Size', message: 'size must be between 1 and 500' },
    ]);
  }
  return reason;
}

function listKeys(context: RouteContext): void {
  const tenantId = context.params.tenant_id ?? '';
  if (!UUID.test(tenantId)) throw problem(400, 'invalid_parameter', 'Invalid tenant id.');
  const access = requireContext(context);
  requireAuthority(access, [VIEW]);
  const paging = pagingOf(context);
  requirePlatformContext(access);
  requirePermission(access, VIEW);
  const tenant = institutionOf(context);
  const versions = keysOf(context.state)
    .filter((key) => key.organisationId === tenant.id)
    .sort((a, b) => b.version - a.version);
  const { items, page } = pageOf(
    versions,
    new URLSearchParams({ page: String(paging.page), size: String(paging.size) }),
  );
  sendJson(context.res, 200, { items: items.map(wireKey), page });
}

async function rotateKey(context: RouteContext): Promise<void> {
  const tenantId = context.params.tenant_id ?? '';
  if (!UUID.test(tenantId)) throw problem(400, 'invalid_parameter', 'Invalid tenant id.');
  const raw = await readBody(context.req);
  const reason = keyReason(raw);
  const access = requireContext(context);
  requireAuthority(access, [ROTATE]);
  requirePlatformContext(access);
  requirePermission(access, ROTATE);
  sendIdempotentWith(context, { reason }, () => {
    const tenant = institutionOf(context);
    if (!ELIGIBLE.includes(tenant.status)) {
      throw problem(
        409,
        'data_keys.tenant_not_eligible',
        "The tenant's data keys cannot change in its current status.",
      );
    }
    const versions = keysOf(context.state).filter((key) => key.organisationId === tenant.id);
    const active = versions.find((key) => key.status === 'ACTIVE');
    if (!active) {
      throw problem(409, 'data_keys.no_active_key', 'The tenant has no active data key to rotate.');
    }
    const next = Math.max(...versions.map((key) => key.version)) + 1;
    active.status = 'DECRYPT_ONLY';
    active.retiredAt = ROTATED_AT;
    keysOf(context.state).push({
      organisationId: tenant.id,
      version: next,
      status: 'ACTIVE',
      algorithm: ALGORITHM,
      kekReference: KEK,
      activatedAt: ROTATED_AT,
      retiredAt: null,
      destroyedAt: null,
      ciphertextCount: 0,
    });
    return {
      status: 200,
      body: { version: next, previous_version: active.version },
    };
  });
}

async function destroyKey(context: RouteContext): Promise<void> {
  const tenantId = context.params.tenant_id ?? '';
  const version = context.params.version_number ?? '';
  if (!UUID.test(tenantId) || !/^-?\d+$/.test(version)) {
    throw problem(400, 'invalid_parameter', 'Invalid path parameter.');
  }
  const reason = keyReason(await readBody(context.req));
  const access = requireContext(context);
  requireAuthority(access, [ROTATE]);
  requirePlatformContext(access);
  requirePermission(access, ROTATE);
  sendIdempotentWith(context, { reason }, () => {
    const tenant = institutionOf(context);
    const key = keysOf(context.state).find(
      (candidate) =>
        candidate.organisationId === tenant.id && candidate.version === Number(version),
    );
    if (!key) {
      throw problem(404, 'data_keys.version_not_found', 'The tenant has no such version.');
    }
    if (key.status !== 'DECRYPT_ONLY') {
      throw problem(409, 'data_keys.version_not_retired', 'Only a retired version is destroyed.');
    }
    if (key.ciphertextCount > 0) {
      throw problem(409, 'data_keys.ciphertext_remains', 'Ciphertext remains under the version.');
    }
    key.status = 'DESTROYED';
    key.destroyedAt = ROTATED_AT;
    return { status: 204, body: undefined };
  });
}

async function rewrapKeys(context: RouteContext): Promise<void> {
  const reason = keyReason(await readBody(context.req));
  const access = requireContext(context);
  requireAuthority(access, [ROTATE]);
  requirePlatformContext(access);
  requirePermission(access, ROTATE);
  sendIdempotentWith(context, { reason }, () => {
    const stale = () =>
      keysOf(context.state).filter((key) => key.status !== 'DESTROYED' && key.kekReference !== KEK);
    const batch = stale().slice(0, context.state.rewrapBatchSize ?? REWRAP_BATCH);
    for (const key of batch) key.kekReference = KEK;
    return { status: 200, body: { rewrapped: batch.length, remaining: stale().length } };
  });
}

export const dataKeyRoutes: Route[] = [
  route('GET', '/api/v1/platform/tenants/:tenant_id/data-keys', listKeys),
  route('POST', '/api/v1/platform/tenants/:tenant_id/data-keys/rotate', rotateKey),
  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/data-keys/:version_number/destroy',
    destroyKey,
  ),
  route('POST', '/api/v1/platform/data-keys/kek-rewrap', rewrapKeys),
];
