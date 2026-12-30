import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { familyInfo, type DepositFamily } from '../families';
import type { AccountStatus } from './deposit-account-contract';
import { statusesOf } from './deposit-account-rules';

export const ACCOUNT_PAGE_SIZE = 20;
export const ACCOUNT_NUMBER_MAX = 100;

export interface DepositAccountQuery {
  /** An account's number or a member's, matched whole. */
  number?: string;
  memberId?: string;
  productId?: string;
  branchId?: string;
  status?: AccountStatus;
  page: number;
  size: number;
}

/** URL to validated query. Open and closed accounts show alike until the list is narrowed. */
export function parseAccountQuery(
  family: DepositFamily,
  params: URLSearchParams,
): DepositAccountQuery {
  const id = (name: string) => {
    const value = params.get(name);
    return value !== null && UUID_PATTERN.test(value) ? value : undefined;
  };
  const number = params.get('number')?.trim();
  return {
    number: number && number.length <= ACCOUNT_NUMBER_MAX ? number : undefined,
    productId: id('product_id'),
    branchId: id('branch_id'),
    status: statusesOf(family).find((value) => value === params.get('status')),
    ...parsePaging(params, ACCOUNT_PAGE_SIZE),
  };
}

export function accountsApiPath(family: DepositFamily, query: DepositAccountQuery): string {
  const { accountsApi, productIdKey } = familyInfo(family);
  return `${accountsApi}${toQueryString({
    number: query.number,
    member_id: query.memberId,
    [productIdKey]: query.productId,
    branch_id: query.branchId,
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
}
