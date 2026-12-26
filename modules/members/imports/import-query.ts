import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';

export const IMPORTS_PATH = '/members/imports';
export const NEW_IMPORT_PATH = `${IMPORTS_PATH}/new`;
export const importHref = (importId: string) => `${IMPORTS_PATH}/${importId}`;

export const IMPORT_STATUSES = [
  'VALIDATING',
  'PENDING',
  'APPROVED',
  'APPLIED',
  'INVALID',
  'REJECTED',
  'WITHDRAWN',
  'FAILED',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export interface ImportQuery {
  status?: ImportStatus;
  page: number;
  size: number;
}

/** URL to validated query: every import unless it names a status. */
export function parseImportQuery(params: URLSearchParams): ImportQuery {
  const query: ImportQuery = parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE);
  const status = IMPORT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const importsPath = ({ status, page, size }: ImportQuery) =>
  `/api/v1/member-imports${toQueryString({ status, page, size })}`;
