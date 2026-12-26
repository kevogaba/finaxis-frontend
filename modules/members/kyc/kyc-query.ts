import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { isoToBusinessDate } from '@/lib/business-date';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';

export const KYC_QUEUE_PATH = '/members/kyc-reviews';

/** The platform's work list holds no other: a finished review is on its member's record. */
export const OPEN_REVIEW_STATUSES = ['DUE', 'PENDING_APPROVAL'] as const;

export interface KycQuery {
  status?: (typeof OPEN_REVIEW_STATUSES)[number];
  /** Past their date, or not past it. */
  overdue?: 'true' | 'false';
  /** ISO, exclusive. */
  dueBefore?: string;
  page: number;
  size: number;
}

/** URL to validated query: what the platform would refuse is dropped. */
export function parseKycQuery(params: URLSearchParams): KycQuery {
  const query: KycQuery = parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE);
  const status = OPEN_REVIEW_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const overdue = (['true', 'false'] as const).find((value) => value === params.get('overdue'));
  if (overdue) query.overdue = overdue;
  const dueBefore = params.get('due_before');
  if (dueBefore && isoToBusinessDate(dueBefore) !== null) query.dueBefore = dueBefore;
  return query;
}

export const kycQueuePath = ({ status, overdue, dueBefore, page, size }: KycQuery) =>
  `/api/v1/kyc-reviews${toQueryString({
    status,
    overdue,
    due_before: dueBefore === undefined ? undefined : (isoToBusinessDate(dueBefore) ?? undefined),
    page,
    size,
  })}`;

/** The reviews of one member, on their record. */
export const kycReviewsHref = (memberId: string) => `/members/${memberId}/kyc-reviews`;
