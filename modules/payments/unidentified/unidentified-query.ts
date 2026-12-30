import { toWireDate } from '@/lib/accounting/wire-date';
import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ITEM_STATUSES, type ItemStatus } from './unidentified-contract';

export const ITEMS_API = '/api/v1/suspense-items';
export const CLAIMS_API = '/api/v1/suspense-resolutions';

export interface ItemQuery {
  /** The list shows what still waits unless asked for the rest. */
  status: ItemStatus;
  branchId?: string;
  /** Only what is past its last day. */
  late: boolean;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseItemQuery(params: URLSearchParams): ItemQuery {
  const status = ITEM_STATUSES.find((value) => value === params.get('status')) ?? 'OPEN';
  const branchId = params.get('branch_id');
  return {
    status,
    // What was settled is never late.
    late: status === 'OPEN' && params.get('late') === '1',
    ...(branchId !== null && UUID_PATTERN.test(branchId) && { branchId }),
    ...parsePaging(params, 20),
  };
}

/** `today` is the business date, `yyyy-mm-dd`, and `null` where nobody asks what is late. */
export const itemsApi = ({ status, branchId, late, page, size }: ItemQuery, today: string | null) =>
  `${ITEMS_API}${toQueryString({
    status,
    branch_id: branchId,
    overdue_on: late && today !== null ? toWireDate(today) : undefined,
    page,
    size,
  })}`;
