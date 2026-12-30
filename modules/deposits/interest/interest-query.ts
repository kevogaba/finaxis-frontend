import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  DECLARATION_STATUSES,
  type DeclarationKind,
  type DeclarationStatus,
} from './interest-contract';

export const DECLARATIONS_API = '/api/v1/deposits/bosa-interest-declarations';
const PAGE_SIZE = 20;

export interface DeclarationQuery {
  productId?: string;
  status?: DeclarationStatus;
  page: number;
  size: number;
}

/** URL to validated query. What isn't valid is dropped, never sent. */
export function parseDeclarationQuery(params: URLSearchParams): DeclarationQuery {
  const productId = params.get('product_id') ?? '';
  return {
    productId: UUID_PATTERN.test(productId) ? productId : undefined,
    status: DECLARATION_STATUSES.find((value) => value === params.get('status')),
    ...parsePaging(params, PAGE_SIZE),
  };
}

export const declarationsApiPath = (
  kind: DeclarationKind,
  { productId, status, page, size }: DeclarationQuery,
): string =>
  `${DECLARATIONS_API}${toQueryString({ bosa_product_id: productId, kind, status, page, size })}`;

export interface ShareQuery {
  owed: boolean;
  page: number;
  size: number;
}

export const parseShareQuery = (params: URLSearchParams): ShareQuery => ({
  owed: params.get('show') === 'owed',
  ...parsePaging(params, PAGE_SIZE),
});
