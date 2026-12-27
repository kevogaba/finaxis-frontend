import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PAYMENT_FILE_STATUSES, type PaymentFileStatus } from './payment-file-contract';

export const PAYMENT_FILES_API = '/api/v1/payout-batches';

export interface PaymentFileQuery {
  status?: PaymentFileStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parsePaymentFileQuery(params: URLSearchParams): PaymentFileQuery {
  const query: PaymentFileQuery = parsePaging(params, 20);
  const status = PAYMENT_FILE_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const paymentFileListApi = ({ status, page, size }: PaymentFileQuery): string =>
  `${PAYMENT_FILES_API}${toQueryString({ status, page, size })}`;

/** The account a new file is paid from, once one was chosen. */
export function parsePayFrom(params: URLSearchParams): string | null {
  const id = params.get('account_id');
  return id !== null && UUID_PATTERN.test(id) ? id : null;
}
