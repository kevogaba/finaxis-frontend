import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { SHARE_ACCOUNT_STATUSES, type ShareAccountStatus } from './share-account-contract';

export const DEFAULT_ACCOUNT_PAGE_SIZE = 20;

export interface ShareAccountQuery {
  memberId?: string;
  productId?: string;
  branchId?: string;
  status?: ShareAccountStatus;
  page: number;
  size: number;
}

/** URL to validated query. The list shows open accounts and closed ones alike until it is narrowed. */
export function parseShareAccountQuery(params: URLSearchParams): ShareAccountQuery {
  const id = (name: string) => {
    const value = params.get(name);
    return value !== null && UUID_PATTERN.test(value) ? value : undefined;
  };
  return {
    productId: id('share_product_id'),
    branchId: id('branch_id'),
    status: SHARE_ACCOUNT_STATUSES.find((value) => value === params.get('status')),
    ...parsePaging(params, DEFAULT_ACCOUNT_PAGE_SIZE),
  };
}

export const shareAccountsApiPath = (query: ShareAccountQuery): string =>
  `/api/v1/share-accounts${toQueryString({
    member_id: query.memberId,
    share_product_id: query.productId,
    branch_id: query.branchId,
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
