import { parsePaging } from '@/lib/api/paging';
import { MAPPING_SET_STATUSES } from '../reference-data';

export interface MappingSetsQuery {
  page: number;
  size: number;
  status: string | null;
}

/** URL → list query. An unknown `status` is ignored (all statuses): the platform would refuse it. */
export function parseMappingSetsQuery(params: URLSearchParams): MappingSetsQuery {
  const status = params.get('status');
  return {
    ...parsePaging(params, 20),
    status: MAPPING_SET_STATUSES.find((entry) => entry.value === status)?.value ?? null,
  };
}
