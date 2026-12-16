import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema, type Page } from '@/lib/api/wire';
import {
  auditPageSchema,
  platformAuditDetailSchema,
  type AuditEvent,
  type PlatformAuditEventDetail,
} from '@/modules/administration/audit/audit-contract';
import { auditApiPath, type AuditQuery } from '@/modules/administration/audit/audit-query';
import { getGlobalUser } from '@/modules/platform-administration/users/global-user-service';

const PLATFORM_AUDIT_PATH = '/api/v1/platform/audit-events';

/** BG-06: the platform organisation's own log (`audit.view` in the platform organisation). */
export function listPlatformAuditEvents(query: AuditQuery): Promise<Page<AuditEvent>> {
  return apiGet(auditApiPath(query, PLATFORM_AUDIT_PATH), auditPageSchema);
}

/** One platform row, every field; the platform has no detail route for a tenant's events. */
export async function getPlatformAuditEvent(eventId: string): Promise<PlatformAuditEventDetail> {
  return apiGet(`${PLATFORM_AUDIT_PATH}/${uuidSchema.parse(eventId)}`, platformAuditDetailSchema);
}

/** One institution's log. An unknown institution answers an empty page, not 404. `async`, so a
 * malformed id rejects (a `load()` failure) instead of throwing past `load()`. */
export async function listInstitutionAuditEvents(
  tenantId: string,
  query: AuditQuery,
): Promise<Page<AuditEvent>> {
  const id = uuidSchema.parse(tenantId).toLowerCase();
  return apiGet(
    auditApiPath(query, `/api/v1/platform/tenants/${id}/audit-events`),
    auditPageSchema,
  );
}

const platformUserName = cache(async (userId: string): Promise<string | null> => {
  try {
    return (await getGlobalUser(userId)).displayName;
  } catch {
    return null;
  }
});

/** Names for the platform workspace: tenant user reads are 403 there, so each actor and subject
 * comes from the platform user directory. An unreadable account resolves to nothing (short id). */
export async function resolvePlatformUserNames(
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const unique = [...new Set(ids)];
  const names = await Promise.all(unique.map((id) => platformUserName(id)));
  return new Map(
    unique.flatMap((id, index) => (names[index] ? [[id, names[index]] as const] : [])),
  );
}
