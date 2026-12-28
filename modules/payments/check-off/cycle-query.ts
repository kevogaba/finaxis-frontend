import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { CYCLE_STATUSES, type CycleStatus } from './cycle-contract';

export const CYCLES_API = '/api/v1/checkoff-cycles';

export interface CycleQuery {
  employerId?: string;
  status?: CycleStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseCycleQuery(params: URLSearchParams): CycleQuery {
  const query: CycleQuery = parsePaging(params, 20);
  const employerId = params.get('employer_id');
  if (employerId !== null && UUID_PATTERN.test(employerId)) query.employerId = employerId;
  const status = CYCLE_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const cyclesApi = ({ employerId, status, page, size }: CycleQuery): string =>
  `${CYCLES_API}${toQueryString({ employer_id: employerId, status, page, size })}`;

export interface ListLineQuery {
  /** Those left out, instead of those on the list. */
  leftOut: boolean;
  page: number;
  size: number;
}

export const LEFT_OUT = 'left_out';

export const parseListLineQuery = (params: URLSearchParams): ListLineQuery => ({
  ...parsePaging(params, 20),
  leftOut: params.get('show') === LEFT_OUT,
});

export const listLinesApi = (cycleId: string, { leftOut, page, size }: ListLineQuery): string =>
  `${CYCLES_API}/${cycleId}/lines${toQueryString({ excluded: String(leftOut), page, size })}`;
