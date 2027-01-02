import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { LOAN_STATUSES, type LoanStatus } from './loan-contract';
import { LOANS_API } from './loan-rules';

export const LOAN_PAGE_SIZE = 20;
export const LOAN_NUMBER_MAX = 100;

export interface LoanQuery {
  /** Matched whole. */
  number?: string;
  memberId?: string;
  applicationId?: string;
  productId?: string;
  branchId?: string;
  status?: LoanStatus;
  late?: boolean;
  daysLateFrom?: number;
  daysLateTo?: number;
  page: number;
  size: number;
}

/** URL to validated query. Every loan shows until the list is narrowed. */
export function parseLoanQuery(params: URLSearchParams): LoanQuery {
  const id = (name: string) => {
    const value = params.get(name);
    return value !== null && UUID_PATTERN.test(value) ? value : undefined;
  };
  const number = params.get('number')?.trim();
  return {
    number: number && number.length <= LOAN_NUMBER_MAX ? number : undefined,
    productId: id('product_id'),
    branchId: id('branch_id'),
    status: LOAN_STATUSES.find((value) => value === params.get('status')),
    ...parsePaging(params, LOAN_PAGE_SIZE),
  };
}

export const loansApiPath = (query: LoanQuery): string =>
  `${LOANS_API}${toQueryString({
    loan_number: query.number,
    member_id: query.memberId,
    loan_application_id: query.applicationId,
    loan_product_id: query.productId,
    branch_id: query.branchId,
    status: query.status,
    late: query.late ? 'true' : undefined,
    days_late_from: query.daysLateFrom,
    days_late_to: query.daysLateTo,
    page: query.page,
    size: query.size,
  })}`;

/** The plan of payments the address asks for, where the loan has or had it; else the one in use. */
export function planOf(params: URLSearchParams, inUse: number): number {
  const asked = params.get('plan') ?? '';
  return /^[1-9]\d{0,3}$/.test(asked) && Number(asked) < inUse ? Number(asked) : inUse;
}
