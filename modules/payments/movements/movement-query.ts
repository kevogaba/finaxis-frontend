import { toWireDate } from '@/lib/accounting/wire-date';
import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { MOVEMENT_STATUSES, type MovementStatus } from './movement-contract';

export const MOVEMENTS_API = '/api/v1/treasury-transfers';

/** What the list can be narrowed to: a status, or what was sent and should have arrived by now. */
export const LATE = 'LATE';
export type MovementFilter = MovementStatus | typeof LATE;

export interface MovementQuery {
  show?: MovementFilter;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseMovementQuery(params: URLSearchParams): MovementQuery {
  const query: MovementQuery = parsePaging(params, 20);
  const show = [...MOVEMENT_STATUSES, LATE].find((value) => value === params.get('status'));
  if (show) query.show = show as MovementFilter;
  return query;
}

/** `today` is the business date, `yyyy-mm-dd`. */
export const movementsApi = ({ show, page, size }: MovementQuery, today: string | null): string =>
  `${MOVEMENTS_API}${toQueryString({
    status: show === LATE ? 'SENT' : show,
    expected_before: show === LATE && today !== null ? toWireDate(today) : undefined,
    page,
    size,
  })}`;
