import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  bylawPageSchema,
  bylawVersionSchema,
  type BylawStatus,
  type BylawVersion,
} from './bylaw-contract';
import { bylawListApiPath, type BylawListQuery } from './bylaw-query';

/** One bounded page of the institution's versions, highest number first, under `bylaw.view`. */
export function listBylawVersions(query: BylawListQuery) {
  return apiGet(bylawListApiPath(query), bylawPageSchema);
}

/** One version of any status. `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getBylawVersion = cache(async (versionId: string) => {
  const id = uuidSchema.parse(versionId);
  return await apiGet(`/api/v1/tenant/bylaws/${id}`, bylawVersionSchema);
});

/**
 * The newest version of a status, or `null`. The platform keeps at most one PENDING version and one
 * APPROVED one (approving a successor supersedes it), so for those two this is the only one.
 */
export async function latestBylawVersion(status: BylawStatus): Promise<BylawVersion | null> {
  const page = await listBylawVersions({ status, page: 0, size: 1 });
  return page.items[0] ?? null;
}
