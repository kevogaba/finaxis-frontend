import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeSwitchRequest } from '../state.mts';
import { isGuardedSwitch, makerCheckerRequired } from './settings.mts';

/**
 * Requests to turn a second-person check off (`MakerCheckerSwitchController`, ADR 0066), in the
 * platform's order: the permission, 404, pending, who may, the reason, then the switch.
 */

const PATH = '/api/v1/tenant/maker-checker-switch-requests';
const DISABLE = 'maker_checker_switch.disable';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

function wire(request: FakeSwitchRequest) {
  return {
    id: request.id,
    setting: request.setting,
    status: request.status,
    request_reason: request.reason,
    requested_by: request.requestedBy,
    requested_at: request.requestedAt,
    decided_by: request.decidedBy ?? null,
    decided_at: request.decidedAt ?? null,
    decision_reason: request.decisionReason ?? null,
  };
}

const requestsOf = ({ state }: RouteContext) => (state.switchRequests ??= []);

function find(context: RouteContext, access: AccessContext): FakeSwitchRequest {
  const id = context.params.request_id;
  const found = requestsOf(context).find(
    (request) => request.id === id && request.organisationId === access.organisation.id,
  );
  if (!found) throw problem(404, 'resource_not_found', 'The resource was not found.');
  return found;
}

const conflict = (code: string, detail: string) =>
  problem(409, `lifecycle.maker_checker_switch_${code}`, detail);

function requireReason(reason: string): void {
  if (reason.trim() === '' || Array.from(reason).length > 500) {
    throw problem(422, 'invalid_operation', 'A reason of 1 to 500 characters is required.');
  }
}

/** Holds the code and the view it implies, whichever branch is selected. */
function writer(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [DISABLE]);
  requireTenantContext(access);
  requirePermission(access, DISABLE);
  return access;
}

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, ['settings.view']);
  requireTenantContext(access);
  requirePermission(access, 'settings.view');
  return access;
}

function requireOn(context: RouteContext, access: AccessContext, setting: string): void {
  if (!isGuardedSwitch(setting)) {
    throw problem(
      422,
      'lifecycle.not_a_maker_checker_switch',
      'The setting is not a maker-checker switch.',
    );
  }
  if (!makerCheckerRequired(context.state, access.organisation.id, setting)) {
    throw conflict('already_off', 'The switch is already off.');
  }
}

const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

function decision(verb: keyof typeof OUTCOMES) {
  return async (context: RouteContext): Promise<void> => {
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject'
        ? (stringField(objectBody(raw, ['reason']), 'reason', { required: true }) ?? '')
        : null;
    const access = writer(context);
    sendIdempotentWith(context, raw ?? {}, () => {
      const request = find(context, access);
      const own = request.requestedBy === access.claims.userId;
      if (request.status !== 'PENDING') {
        throw conflict('request_not_pending', 'The request is not pending.');
      }
      if (verb === 'withdraw' ? !own : own) {
        throw verb === 'withdraw'
          ? problem(
              403,
              'lifecycle.maker_checker_switch_not_requester',
              'Only the requester may withdraw this request.',
            )
          : problem(
              403,
              'lifecycle.maker_checker_switch_self_decision',
              'The requester may not decide this request.',
            );
      }
      if (reason !== null) requireReason(reason);
      if (verb === 'approve') {
        if (request.requesterLostPermission) {
          throw conflict('request_stale', 'The requester no longer holds the permission.');
        }
        requireOn(context, access, request.setting);
        const settings = context.state.tenantSettings.filter(
          ({ key, organisationId }) =>
            key !== request.setting || organisationId !== request.organisationId,
        );
        context.state.tenantSettings = [
          ...settings,
          {
            organisationId: request.organisationId,
            key: request.setting,
            value: 'false',
            valueType: 'BOOLEAN',
            sensitive: false,
          },
        ];
      }
      Object.assign(request, {
        status: OUTCOMES[verb],
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
      });
      return { status: 200, body: wire(request) };
    });
  };
}

export const switchRequestRoutes: Route[] = [
  route('GET', PATH, (context) => {
    const access = reader(context);
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'A request parameter is invalid.');
    }
    const items = requestsOf(context)
      .filter(({ organisationId }) => organisationId === access.organisation.id)
      .filter((request) => status === null || request.status === status)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    sendNamed(context, pageOf(items.map(wire), context.query));
  }),
  route('GET', `${PATH}/:request_id`, (context) => {
    sendNamed(context, wire(find(context, reader(context))));
  }),
  route('POST', PATH, async (context) => {
    const body = objectBody(await readBody(context.req), ['setting', 'reason']);
    const setting = stringField(body, 'setting', { required: true }) ?? '';
    const reason = stringField(body, 'reason', { required: true }) ?? '';
    const access = writer(context);
    sendIdempotentWith(context, body, () => {
      if (!isGuardedSwitch(setting)) requireOn(context, access, setting);
      requireReason(reason);
      requireOn(context, access, setting);
      const waiting = requestsOf(context).some(
        (request) =>
          request.setting === setting &&
          request.status === 'PENDING' &&
          request.organisationId === access.organisation.id,
      );
      if (waiting) {
        throw conflict('request_pending', 'A request to turn this switch off is already pending.');
      }
      const request: FakeSwitchRequest = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        setting,
        status: 'PENDING',
        reason,
        requestedBy: access.claims.userId,
        requestedAt: new Date().toISOString(),
      };
      requestsOf(context).push(request);
      return { status: 201, body: wire(request) };
    });
  }),
  route('POST', `${PATH}/:request_id/approve`, decision('approve')),
  route('POST', `${PATH}/:request_id/reject`, decision('reject')),
  route('POST', `${PATH}/:request_id/withdraw`, decision('withdraw')),
];
