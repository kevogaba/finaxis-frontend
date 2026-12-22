import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { dataKeyPageSchema } from './data-key-contract';
import { dataKeyListApiPath, type DataKeyListQuery } from './data-key-query';

/**
 * One page of an institution's data-key versions, newest first. The platform authorises the read
 * (`tenant_data_key.view`); a caller without it gets a 403 back. Server-paginated (AGENTS.md).
 */
export function listTenantDataKeys(tenantId: string, query: DataKeyListQuery) {
  return apiGet(dataKeyListApiPath(uuidSchema.parse(tenantId), query), dataKeyPageSchema);
}
