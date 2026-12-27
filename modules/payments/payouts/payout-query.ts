import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  PAYOUT_CHANNELS,
  PAYOUT_STATUSES,
  type PayoutChannel,
  type PayoutStatus,
} from './payout-contract';

export const PAYOUTS_API = '/api/v1/payouts';
export const PAYOUT_NUMBER_MAX = 40;

export interface PayoutQuery {
  number?: string;
  channel?: PayoutChannel;
  status?: PayoutStatus;
  branchId?: string;
  memberId?: string;
  /** The payment file they are in; no list's address names one. */
  batchId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parsePayoutQuery(params: URLSearchParams): PayoutQuery {
  const query: PayoutQuery = parsePaging(params, 20);
  const number = params.get('payout_number')?.trim();
  if (number && number.length <= PAYOUT_NUMBER_MAX) query.number = number;
  const channel = PAYOUT_CHANNELS.find((value) => value === params.get('channel'));
  if (channel) query.channel = channel;
  const status = PAYOUT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  const memberId = params.get('member_id');
  if (memberId !== null && UUID_PATTERN.test(memberId)) query.memberId = memberId;
  return query;
}

export const isFiltered = ({ page: _page, size: _size, ...filters }: PayoutQuery): boolean =>
  Object.keys(filters).length > 0;

export const payoutListApi = (query: PayoutQuery): string =>
  `${PAYOUTS_API}${toQueryString({
    payout_number: query.number,
    channel: query.channel,
    status: query.status,
    branch_id: query.branchId,
    member_id: query.memberId,
    payout_batch_id: query.batchId,
    page: query.page,
    size: query.size,
  })}`;
