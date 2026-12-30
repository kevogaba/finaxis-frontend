import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import {
  FILE_KINDS,
  LAYOUT_STATUSES,
  type FileKind,
  type LayoutStatus,
} from './file-layout-contract';

export interface LayoutQuery {
  kind?: FileKind;
  status?: LayoutStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseLayoutQuery(params: URLSearchParams): LayoutQuery {
  const query: LayoutQuery = parsePaging(params, 20);
  const kind = FILE_KINDS.find((value) => value === params.get('kind'));
  if (kind) query.kind = kind;
  const status = LAYOUT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const layoutListApiPath = ({ kind, status, page, size }: LayoutQuery): string =>
  `/api/v1/tenant/payment-file-profiles${toQueryString({ kind, status, page, size })}`;
