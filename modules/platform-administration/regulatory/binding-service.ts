import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { regulatoryBindingPageSchema } from './binding-contract';
import { bindingListApiPath, type BindingListQuery } from './binding-query';

/**
 * One page of an institution's bindings, newest request first. The platform authorises the read
 * (`regulatory_pack.view`); a caller without it gets a 403 back. Server-paginated (AGENTS.md).
 */
export function listTenantBindings(tenantId: string, query: BindingListQuery) {
  return apiGet(bindingListApiPath(uuidSchema.parse(tenantId), query), regulatoryBindingPageSchema);
}
