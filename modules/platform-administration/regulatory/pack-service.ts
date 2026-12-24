import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  regulatoryPackPageSchema,
  regulatoryPackSchema,
  regulatoryPackVersionDetailSchema,
  regulatoryPackVersionDiffSchema,
  regulatoryPackVersionPageSchema,
} from './pack-contract';
import {
  packApiPath,
  packListApiPath,
  packVersionApiPath,
  packVersionDiffApiPath,
  packVersionListApiPath,
  type PackListQuery,
  type PackVersionListQuery,
} from './pack-query';

/**
 * One country's packs, one page of the backend's maximum (100), in the given status. The platform
 * authorises the read itself (`regulatory_pack.view`); a caller without it gets a 403 back.
 * A bounded picker option set, not a data-listing directory (AGENTS.md, named exception).
 */
export function listCountryPacks(countryCode: string, status?: 'ACTIVE') {
  return apiGet(
    `/api/v1/platform/regulatory-packs${toQueryString({
      market_code: countryCode,
      status,
      size: 100,
    })}`,
    regulatoryPackPageSchema,
  );
}

/** One page of the platform's packs, by pack code (`regulatory_pack.view`, paged in the URL). */
export function listRegulatoryPacks(query: PackListQuery) {
  return apiGet(packListApiPath(query), regulatoryPackPageSchema);
}

/** One pack, in any status (`regulatory_pack.view`). One read per request: the record's header and
 * its first tab share it. `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getRegulatoryPack = cache(async (packId: string) => {
  return await apiGet(packApiPath(uuidSchema.parse(packId)), regulatoryPackSchema);
});

/** One page of a pack's versions, newest version number first. */
export function listPackVersions(packId: string, query: PackVersionListQuery) {
  return apiGet(
    packVersionListApiPath(uuidSchema.parse(packId), query),
    regulatoryPackVersionPageSchema,
  );
}

/** One version of a pack with its parameters at their current revision. */
export function getPackVersion(packId: string, versionId: string) {
  return apiGet(
    packVersionApiPath(uuidSchema.parse(packId), uuidSchema.parse(versionId)),
    regulatoryPackVersionDetailSchema,
  );
}

/** The keys that differ between a version and its predecessor. */
export function diffPackVersion(packId: string, versionId: string) {
  return apiGet(
    packVersionDiffApiPath(uuidSchema.parse(packId), uuidSchema.parse(versionId)),
    regulatoryPackVersionDiffSchema,
  );
}
