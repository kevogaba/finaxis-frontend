import 'server-only';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { searchResultSchema, type SearchResult } from './search-contract';

/** `GET /tenant/search?q=`: the caller's own permissions decide which groups come back. */
export function searchTenant(q: string): Promise<SearchResult> {
  return apiGet(`/api/v1/tenant/search${toQueryString({ q })}`, searchResultSchema);
}
