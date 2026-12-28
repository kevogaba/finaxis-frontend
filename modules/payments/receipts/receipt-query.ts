import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { isoToBusinessDate } from '@/lib/business-date';
import { CHANNELS, RECEIPT_STATUSES, type Channel, type ReceiptStatus } from './receipt-contract';

export const RECEIPTS_API = '/api/v1/receipts';
export const RECEIPT_NUMBER_MAX = 40;

export interface ReceiptQuery {
  number?: string;
  channel?: Channel;
  status?: ReceiptStatus;
  branchId?: string;
  /** Set by the member's own record, never read from an address. */
  memberId?: string;
  /** Set by a month of check-off, never read from an address. */
  employerId?: string;
  /** `dd-MM-yyyy`, as the platform takes them; both ends are included. */
  from?: string;
  to?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseReceiptQuery(params: URLSearchParams): ReceiptQuery {
  const query: ReceiptQuery = parsePaging(params, 20);
  const number = params.get('receipt_number')?.trim();
  if (number && number.length <= RECEIPT_NUMBER_MAX) query.number = number;
  const channel = CHANNELS.find((value) => value === params.get('channel'));
  if (channel) query.channel = channel;
  const status = RECEIPT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  const from = isoToBusinessDate(params.get('from') ?? '');
  if (from) query.from = from;
  const to = isoToBusinessDate(params.get('to') ?? '');
  if (to) query.to = to;
  return query;
}

export const isFiltered = ({ page: _page, size: _size, ...filters }: ReceiptQuery): boolean =>
  Object.keys(filters).length > 0;

export const receiptListApiPath = (query: ReceiptQuery): string =>
  `${RECEIPTS_API}${toQueryString({
    receipt_number: query.number,
    channel: query.channel,
    status: query.status,
    branch_id: query.branchId,
    member_id: query.memberId,
    employer_id: query.employerId,
    from: query.from,
    to: query.to,
    page: query.page,
    size: query.size,
  })}`;
