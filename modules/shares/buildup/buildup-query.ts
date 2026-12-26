import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';

export const DEFAULT_ARREARS_PAGE_SIZE = 20;

export interface ShareArrearsQuery {
  branchId: string | null;
  cursor: string | null;
  size: number;
  /** The link's place in the list couldn't be read, so the first page is shown. */
  malformed: boolean;
}

/** URL to validated query. The cursor is the last member id of the page before. */
export function parseShareArrearsQuery(params: URLSearchParams): ShareArrearsQuery {
  const { cursor, size, malformed } = parseCursorPaging(params, DEFAULT_ARREARS_PAGE_SIZE);
  const branchId = params.get('branch_id');
  const usable = !malformed && (cursor === null || UUID_PATTERN.test(cursor));
  return {
    branchId: branchId !== null && UUID_PATTERN.test(branchId) ? branchId : null,
    cursor: usable ? cursor : null,
    size,
    malformed: !usable,
  };
}

export const shareArrearsApiPath = ({ branchId, cursor, size }: ShareArrearsQuery): string =>
  `/api/v1/share-buildup-arrears${toQueryString({
    branch_id: branchId ?? undefined,
    cursor: cursor ?? undefined,
    size,
  })}`;
