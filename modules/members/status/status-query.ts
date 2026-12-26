import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';

export const STATUS_QUEUE_PATH = '/members/changes/status';

export const STATUS_KINDS = ['SUSPEND', 'LIFT', 'REACTIVATE'] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

export const STATUS_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;

export interface StatusQuery {
  /** Always one: the platform lists one at a time. */
  status: (typeof STATUS_REQUEST_STATUSES)[number];
  kind?: StatusKind;
  page: number;
  size: number;
}

/** URL to validated query: what waits for a decision unless it names another status. */
export function parseStatusQuery(params: URLSearchParams): StatusQuery {
  const query: StatusQuery = {
    status: STATUS_REQUEST_STATUSES.find((value) => value === params.get('status')) ?? 'PENDING',
    ...parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE),
  };
  const kind = STATUS_KINDS.find((value) => value === params.get('kind'));
  if (kind) query.kind = kind;
  return query;
}

export const statusQueuePath = ({ status, kind, page, size }: StatusQuery) =>
  `/api/v1/member-status-requests${toQueryString({ status, kind, page, size })}`;

/** The status changes of one member, on their record. */
export const statusChangesHref = (memberId: string) => `/members/${memberId}/status-changes`;
