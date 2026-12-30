import { parseCursorPaging } from './cursor-paging';
import { toQueryString } from './query-string';
import { UUID_PATTERN } from './wire';

export const BRANCH_CURSOR_PAGE_SIZE = 20;

/** A list narrowed to a branch alone, whose cursor is the id its last page ended on. */
export interface BranchCursorQuery {
  branchId: string | null;
  cursor: string | null;
  size: number;
  /** The link's place in the list couldn't be read, so the first page is shown. */
  malformed: boolean;
}

export function parseBranchCursorQuery(params: URLSearchParams): BranchCursorQuery {
  const { cursor, size, malformed } = parseCursorPaging(params, BRANCH_CURSOR_PAGE_SIZE);
  const branchId = params.get('branch_id');
  const usable = !malformed && (cursor === null || UUID_PATTERN.test(cursor));
  return {
    branchId: branchId !== null && UUID_PATTERN.test(branchId) ? branchId : null,
    cursor: usable ? cursor : null,
    size,
    malformed: !usable,
  };
}

export const branchCursorPath = (
  path: string,
  { branchId, cursor, size }: BranchCursorQuery,
): string =>
  `${path}${toQueryString({
    branch_id: branchId ?? undefined,
    cursor: cursor ?? undefined,
    size,
  })}`;
