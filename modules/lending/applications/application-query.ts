import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  APPLICATION_STATUSES,
  REVIEW_STAGES,
  type ApplicationStatus,
  type ReviewStage,
} from './application-contract';
import { APPLICATIONS_API } from './application-rules';

export const APPLICATION_PAGE_SIZE = 20;

export interface ApplicationQuery {
  status?: ApplicationStatus;
  memberId?: string;
  branchId?: string;
  stage?: ReviewStage;
  /** Past the day it must be decided by. */
  overdue?: boolean;
  /** Only those this person can decide on now, the most urgent first. */
  waitingForMe?: boolean;
  page: number;
  size: number;
}

/** Where an application waits once it was decided: for the member's answer, then for the payout. */
export const TO_PAY_STATUSES = ['OFFERED', 'ACCEPTED'] as const;
export type ToPayStatus = (typeof TO_PAY_STATUSES)[number];

const branchOf = (params: URLSearchParams) => {
  const branchId = params.get('branch_id');
  return branchId !== null && UUID_PATTERN.test(branchId) ? branchId : undefined;
};

/** URL to validated query. Every application shows until the list is narrowed. */
export const parseApplicationQuery = (params: URLSearchParams): ApplicationQuery => ({
  status: APPLICATION_STATUSES.find((status) => status === params.get('status')),
  stage: REVIEW_STAGES.find((stage) => stage === params.get('stage')),
  branchId: branchOf(params),
  overdue: params.get('overdue') === 'true' ? true : undefined,
  ...parsePaging(params, APPLICATION_PAGE_SIZE),
});

/** The platform takes one status at a time, so this list is the one or the other. */
export const parseToPayQuery = (
  params: URLSearchParams,
): ApplicationQuery & { status: ToPayStatus } => ({
  status: TO_PAY_STATUSES.find((status) => status === params.get('status')) ?? 'ACCEPTED',
  branchId: branchOf(params),
  ...parsePaging(params, APPLICATION_PAGE_SIZE),
});

export const applicationsApiPath = (query: ApplicationQuery): string =>
  `${APPLICATIONS_API}${toQueryString({
    status: query.status,
    member_id: query.memberId,
    branch_id: query.branchId,
    open_stage: query.stage,
    overdue: query.overdue ? 'true' : undefined,
    waiting_for_me: query.waitingForMe ? 'true' : undefined,
    page: query.page,
    size: query.size,
  })}`;
