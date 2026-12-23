import 'server-only';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { regulatoryPackPageSchema } from './pack-contract';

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
