import { randomUUID } from 'node:crypto';
import {
  PLATFORM_ORGANISATION_ID,
  requireContext,
  requirePermission,
  requirePlatformContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeOrganisation, RunState } from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { REGULATORY_PACKS } from './regulatory-packs.mts';
import type { FakeRegulatoryPack } from './regulatory-packs.mts';

/**
 * A tenant's regulatory binding as the platform stores it (`organisation_regulatory_binding`, ADR
 * 0060 W2, Q5, Q6; #513). Dates are ISO here and `dd-MM-yyyy` on the wire.
 */
export interface FakeRegulatoryBinding {
  id: string;
  organisationId: string;
  packCode: string;
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'ENDED' | 'REJECTED' | 'WITHDRAWN';
  effectiveFrom: string | null;
  effectiveTo: string | null;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

const STATUSES: readonly FakeRegulatoryBinding['status'][] = [
  'PENDING_APPROVAL',
  'ACTIVE',
  'ENDED',
  'REJECTED',
  'WITHDRAWN',
];
const MAX_REASON = 500;
const OPERATING = ['ACTIVE', 'SUSPENDED'];
/** The fake's seeded binding date: the start of the seeded packs' first version (V64). */
const SEEDED_FROM = '2026-01-01';

/** `regulatory_binding_*` refusals, in the platform's order. */
const refusal = (status: number, code: string, detail: string) => problem(status, code, detail);
const tenantNotFound = () =>
  refusal(404, 'regulatory.binding_tenant_not_found', 'Institution not found.');
const bindingNotFound = () =>
  refusal(404, 'regulatory.binding_not_found', 'Regulatory binding not found.');
const platformOrganisation = () =>
  refusal(409, 'regulatory.binding_platform_organisation', 'The platform cannot be bound.');
const notOperating = () =>
  refusal(409, 'regulatory.binding_tenant_not_operating', "The institution's status is wrong.");
const pendingExists = () =>
  refusal(409, 'regulatory.binding_pending_exists', 'A binding is already pending.');
const transitionNotAllowed = () =>
  refusal(409, 'regulatory.binding_transition_not_allowed', 'This binding is not pending.');
const checkerIsRequester = () =>
  refusal(403, 'regulatory.binding_checker_is_requester', 'The requester cannot decide it.');
const packNotFound = () =>
  refusal(422, 'regulatory.binding_pack_not_found', 'The pack is not known.');
const marketMismatch = () =>
  refusal(422, 'regulatory.binding_market_mismatch', 'The pack is for another market.');
const packUnchanged = () =>
  refusal(422, 'regulatory.binding_pack_unchanged', 'The pack is already bound.');
const effectiveFromRequired = () =>
  refusal(422, 'regulatory.binding_effective_from_required', 'A change needs a start date.');
const effectiveFromNotAllowed = () =>
  refusal(422, 'regulatory.binding_effective_from_not_allowed', 'An initial binding has no start.');
const effectiveFromNotFuture = () =>
  refusal(422, 'regulatory.binding_effective_from_not_future', 'The start is not after today.');
const startsBeforePredecessor = () =>
  refusal(422, 'regulatory.binding_starts_before_predecessor', 'The start is too early.');
const reasonInvalid = () =>
  refusal(422, 'regulatory.binding_reason_invalid', 'Give a reason of 1 to 500 characters.');

const isoWire = (iso: string): string => {
  const [year = '', month = '', day = ''] = iso.split('-');
  return `${day}-${month}-${year}`;
};

const bindingWire = (binding: FakeRegulatoryBinding) => {
  const pack = REGULATORY_PACKS.find((candidate) => candidate.packCode === binding.packCode);
  return {
    id: binding.id,
    organisation_id: binding.organisationId,
    pack_id: pack?.id ?? null,
    regulatory_pack_code: binding.packCode,
    status: binding.status,
    effective_from: binding.effectiveFrom === null ? null : isoWire(binding.effectiveFrom),
    effective_to: binding.effectiveTo === null ? null : isoWire(binding.effectiveTo),
    requested_by: binding.requestedBy,
    requested_at: binding.requestedAt,
    decided_by: binding.decidedBy,
    decided_at: binding.decidedAt,
    decision_reason: binding.decisionReason,
  };
};

/**
 * The run's bindings, seeded on first use: each operating tenant bound by its seeded pack code (the
 * scenario sets it) is ACTIVE from the seeded date, so a run starts with the institution's history.
 * A scenario that needs more sets `regulatoryBindings` itself, and then nothing is seeded.
 */
function bindingsOf(state: RunState): FakeRegulatoryBinding[] {
  state.regulatoryBindings ??= state.organisations.flatMap((tenant) =>
    tenant.regulatoryPackCode &&
    OPERATING.includes(tenant.status) &&
    tenant.id !== PLATFORM_ORGANISATION_ID
      ? [
          {
            id: randomUUID(),
            organisationId: tenant.id,
            packCode: tenant.regulatoryPackCode,
            status: 'ACTIVE' as const,
            effectiveFrom: SEEDED_FROM,
            effectiveTo: null,
            requestedBy: state.actorUserId,
            requestedAt: '2026-01-01T09:00:00.000+03:00',
            decidedBy: state.actorUserId,
            decidedAt: '2026-01-01T09:00:00.000+03:00',
            decisionReason: null,
          },
        ]
      : [],
  );
  return state.regulatoryBindings;
}

/** The tenant a binding route names; the platform organisation has no binding (409 on a write). */
function findTenant(context: RouteContext): FakeOrganisation {
  const tenant = context.state.organisations.find(
    (candidate) => candidate.id === context.params.tenant_id,
  );
  if (!tenant) throw tenantNotFound();
  return tenant;
}

function platformAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requirePlatformContext(access);
  return access;
}

/** Today's business date as ISO: the tenant's, or the wall clock when the run has none. */
function businessDateFor(state: RunState, organisationId: string): string {
  return businessDateOf(state, organisationId) ?? new Date().toISOString().slice(0, 10);
}

function packOf(code: string, marketCode: string): FakeRegulatoryPack {
  const pack = REGULATORY_PACKS.find((candidate) => candidate.packCode === code);
  if (!pack) throw packNotFound();
  if (pack.marketCode !== marketCode) throw marketMismatch();
  return pack;
}

/** The ACTIVE binding in force, if any (one at most, by the exclusion constraint). */
const activeOf = (bindings: FakeRegulatoryBinding[], organisationId: string) =>
  bindings.find(
    (binding) => binding.organisationId === organisationId && binding.status === 'ACTIVE',
  );

const pendingOf = (bindings: FakeRegulatoryBinding[], organisationId: string) =>
  bindings.find(
    (binding) => binding.organisationId === organisationId && binding.status === 'PENDING_APPROVAL',
  );

/** The start window (`requireStartWindow`): after the business date, and after the predecessor. */
function requireStartWindow(predecessor: FakeRegulatoryBinding, from: string, today: string): void {
  if (from <= today) throw effectiveFromNotFuture();
  if (predecessor.effectiveFrom !== null && from <= predecessor.effectiveFrom) {
    throw startsBeforePredecessor();
  }
}

/** The tenant's status and the platform organisation checks (`lockOperating`), in that order. */
function requireOperating(
  tenant: FakeOrganisation | null,
  organisationId: string,
): FakeOrganisation {
  if (organisationId === PLATFORM_ORGANISATION_ID) throw platformOrganisation();
  if (tenant === null) throw tenantNotFound();
  if (!OPERATING.includes(tenant.status)) throw notOperating();
  return tenant;
}

function listBindings(context: RouteContext): void {
  const access = platformAccess(context);
  requirePermission(access, 'regulatory_pack.view');
  const { query } = context;
  const status = query.get('status');
  if (status !== null && status !== '' && !STATUSES.includes(status as never)) {
    throw problem(400, 'invalid_parameter', 'Invalid status.');
  }
  // The platform organisation lists an empty page; an unknown tenant is a 404 even with no rows.
  const tenantId = context.params.tenant_id ?? '';
  const tenant = tenantId === PLATFORM_ORGANISATION_ID ? null : findTenant(context);
  const items =
    tenant === null
      ? []
      : bindingsOf(context.state)
          .filter((binding) => binding.organisationId === tenant.id)
          .filter((binding) => !status || binding.status === status)
          .sort((a, b) =>
            a.requestedAt < b.requestedAt ? 1 : a.requestedAt > b.requestedAt ? -1 : 0,
          );
  sendJson(context.res, 200, pageOf(items.map(bindingWire), query));
}

function readBinding(context: RouteContext): void {
  const access = platformAccess(context);
  requirePermission(access, 'regulatory_pack.view');
  const tenant = findTenant(context);
  const binding = bindingsOf(context.state).find(
    (candidate) =>
      candidate.id === context.params.binding_id && candidate.organisationId === tenant.id,
  );
  if (!binding) throw bindingNotFound();
  sendJson(context.res, 200, bindingWire(binding));
}

async function requestBinding(context: RouteContext): Promise<void> {
  const access = platformAccess(context);
  requirePermission(access, 'regulatory_binding.request');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['regulatory_pack_code', 'effective_from']);
  const packCode = stringField(body, 'regulatory_pack_code', { required: true }) ?? '';
  const effectiveFromWire = stringField(body, 'effective_from', { required: false });
  sendIdempotentWith(context, raw, () => {
    const tenantId = context.params.tenant_id ?? '';
    const tenant = tenantId === PLATFORM_ORGANISATION_ID ? null : findTenant(context);
    const organisation = requireOperating(tenant, tenantId);
    const bindings = bindingsOf(context.state);
    if (pendingOf(bindings, organisation.id)) throw pendingExists();
    const open = activeOf(bindings, organisation.id);
    const pack = packOf(packCode, organisation.countryCode);
    const today = businessDateFor(context.state, organisation.id);
    let effectiveFrom: string | null = null;
    if (open === undefined) {
      if (effectiveFromWire !== null) throw effectiveFromNotAllowed();
    } else {
      if (open.packCode === pack.packCode) throw packUnchanged();
      if (effectiveFromWire === null) throw effectiveFromRequired();
      effectiveFrom = effectiveFromWire.split('-').reverse().join('-');
      requireStartWindow(open, effectiveFrom, today);
    }
    const binding: FakeRegulatoryBinding = {
      id: randomUUID(),
      organisationId: organisation.id,
      packCode: pack.packCode,
      status: 'PENDING_APPROVAL',
      effectiveFrom,
      effectiveTo: null,
      requestedBy: access.claims.userId,
      requestedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
    };
    bindings.push(binding);
    return { status: 201, body: bindingWire(binding) };
  });
}

/** A decision's shared checks, in the platform's order (`lockOperating`, `lockPendingOf`, the
 * requester). */
function decidable(context: RouteContext): {
  organisation: FakeOrganisation;
  binding: FakeRegulatoryBinding;
} {
  const tenantId = context.params.tenant_id ?? '';
  const tenant = tenantId === PLATFORM_ORGANISATION_ID ? null : findTenant(context);
  const organisation = requireOperating(tenant, tenantId);
  const binding = bindingsOf(context.state).find(
    (candidate) =>
      candidate.id === context.params.binding_id && candidate.organisationId === organisation.id,
  );
  if (!binding) throw bindingNotFound();
  if (binding.status !== 'PENDING_APPROVAL') throw transitionNotAllowed();
  return { organisation, binding };
}

async function approveBinding(context: RouteContext): Promise<void> {
  const access = platformAccess(context);
  requirePermission(access, 'regulatory_binding.approve');
  const raw = await readBody(context.req);
  sendIdempotentWith(context, raw ?? {}, () => {
    const { organisation, binding } = decidable(context);
    if (binding.requestedBy === access.claims.userId) throw checkerIsRequester();
    // The platform repeats the pack lookup at approval (`requirePackById`).
    packOf(binding.packCode, organisation.countryCode);
    const bindings = bindingsOf(context.state);
    const open = activeOf(bindings, organisation.id);
    const today = businessDateFor(context.state, organisation.id);
    let start: string;
    if (open === undefined) {
      if (binding.effectiveFrom !== null) throw effectiveFromNotAllowed();
      start = today;
    } else {
      if (binding.effectiveFrom === null) throw effectiveFromRequired();
      start = binding.effectiveFrom;
      requireStartWindow(open, start, today);
      open.status = 'ENDED';
      open.effectiveTo = previousDay(start);
    }
    binding.status = 'ACTIVE';
    binding.effectiveFrom = start;
    binding.decidedBy = access.claims.userId;
    binding.decidedAt = new Date().toISOString();
    // The institution's pack changes once the binding has started; a later start leaves it as it is.
    if (start <= today) organisation.regulatoryPackCode = binding.packCode;
    return { status: 200, body: bindingWire(binding) };
  });
}

/** The day before an ISO date. */
function previousDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

async function rejectBinding(context: RouteContext): Promise<void> {
  const access = platformAccess(context);
  requirePermission(access, 'regulatory_binding.approve');
  const raw = await readBody(context.req);
  const reason =
    raw !== null && typeof raw === 'object' && 'reason' in raw ? raw.reason : undefined;
  sendIdempotentWith(context, raw ?? {}, () => {
    const { binding } = decidable(context);
    if (binding.requestedBy === access.claims.userId) throw checkerIsRequester();
    if (
      typeof reason !== 'string' ||
      reason.trim() === '' ||
      Array.from(reason).length > MAX_REASON
    ) {
      throw reasonInvalid();
    }
    binding.status = 'REJECTED';
    binding.decidedBy = access.claims.userId;
    binding.decidedAt = new Date().toISOString();
    binding.decisionReason = reason;
    return { status: 200, body: bindingWire(binding) };
  });
}

export const regulatoryBindingRoutes: Route[] = [
  route('GET', '/api/v1/platform/tenants/:tenant_id/regulatory-bindings', listBindings),
  route('GET', '/api/v1/platform/tenants/:tenant_id/regulatory-bindings/:binding_id', readBinding),
  route('POST', '/api/v1/platform/tenants/:tenant_id/regulatory-bindings', requestBinding),
  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/regulatory-bindings/:binding_id/approve',
    approveBinding,
  ),
  route(
    'POST',
    '/api/v1/platform/tenants/:tenant_id/regulatory-bindings/:binding_id/reject',
    rejectBinding,
  ),
];
