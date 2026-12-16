import { randomUUID } from 'node:crypto';
import type { AccessContext } from './access.mts';
import type { RunState } from './state.mts';

const HIGH_VERB =
  /^(suspend|close|lock|deactivate|start_deactivation|complete_deactivation|deprovision|self_approve|archive|assign_permission|remove_permission)|^revoke|_deprovisioning$|_revoked$/;

/** The platform's severity policy: a refusal, or a verb that ends or grants access, is HIGH. */
function policySeverity(action: string, outcome: string): string {
  if (outcome === 'DENIED') return 'HIGH';
  const verb = action.split('.')[1] ?? '';
  return HIGH_VERB.test(verb) ? 'HIGH' : 'INFO';
}

/**
 * Appends a `FakeAuditEvent` for a successful mutation (contract §E.4 stamps the actor's selected
 * branch, or null at institution level). Callers invoke this inside `produce`, after the state
 * change, so a lock timeout, a conflict, or an idempotent replay never records one; a refusal the
 * platform records through `recordIndependently` passes `outcome: 'DENIED'` before it throws. The
 * row lands in the actor's organisation's log unless `organisationId` names another: a platform
 * action on a tenant is written to that tenant's log, which the platform reads per institution
 * (`/platform/tenants/{id}/audit-events`); an account's own lifecycle rows are written under the
 * PLATFORM organisation (contract §G, BG-06).
 */
export function recordAuditEvent(
  state: RunState,
  access: AccessContext,
  event: {
    entityType: string;
    entityId: string | null;
    action: string;
    reason: string | null;
    organisationId?: string;
    /** The platform's policy severity unless a row names its own (a maker-checker switch is `HIGH`). */
    severity?: string;
    /** `SUCCESS` unless the platform records a refusal (`DENIED`). */
    outcome?: string;
    /** The selected branch unless the row names the branch it is about. */
    branchId?: string | null;
    /** The user the event is about; a USER entity's own id when omitted. */
    subjectUserId?: string | null;
    beforeJson?: string;
    afterJson?: string;
    /** `metadata_json`'s keys, e.g. `selfApproved` on a relaxed maker-checker approval. */
    metadata?: Record<string, string>;
  },
): void {
  state.auditEvents.push({
    id: randomUUID(),
    organisationId: event.organisationId ?? access.organisation.id,
    occurredAt: new Date().toISOString(),
    actorUserId: access.claims.userId,
    actorType: 'USER',
    subjectUserId:
      event.subjectUserId === undefined
        ? event.entityType === 'USER' || event.entityType === 'USER_ACCOUNT'
          ? event.entityId
          : null
        : event.subjectUserId,
    branchId: event.branchId === undefined ? access.claims.branchId : event.branchId,
    entityType: event.entityType,
    entityId: event.entityId,
    action: event.action,
    outcome: event.outcome ?? 'SUCCESS',
    severity: event.severity ?? policySeverity(event.action, event.outcome ?? 'SUCCESS'),
    reason: event.reason,
    beforeJson: event.beforeJson ?? null,
    afterJson: event.afterJson ?? null,
    metadataJson: JSON.stringify(event.metadata ?? {}),
  });
}
