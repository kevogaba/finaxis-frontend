import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { EMPLOYER_STATUSES, type EmployerStatus } from './employer-contract';

const DEFAULT_PAGE_SIZE = 20;

/** The platform refuses a longer search. */
export const EMPLOYER_SEARCH_MAX = 200;

export interface EmployerQuery {
  q?: string;
  /** Without one the list holds every status, rejected and withdrawn registrations too. */
  status?: EmployerStatus;
  /** Only what waits for a second person. */
  pending?: true;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseEmployerQuery(params: URLSearchParams): EmployerQuery {
  const query: EmployerQuery = parsePaging(params, DEFAULT_PAGE_SIZE);
  const q = params.get('q')?.trim().slice(0, EMPLOYER_SEARCH_MAX);
  if (q) query.q = q;
  const status = EMPLOYER_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  if (params.get('pending') === 'true') query.pending = true;
  return query;
}

export function employerListApiPath(query: EmployerQuery): string {
  return `/api/v1/tenant/employers${toQueryString({
    q: query.q,
    status: query.status,
    pending: query.pending ? 'true' : undefined,
    page: query.page,
    size: query.size,
  })}`;
}
