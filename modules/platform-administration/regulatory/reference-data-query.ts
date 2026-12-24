import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { isoToBusinessDate } from '@/lib/business-date';
import {
  CHART_TEMPLATE_STATUSES,
  CLASSIFICATION_SCHEMES,
} from '@/modules/accounting/reference-data';
import { DEFAULT_PACK_PAGE_SIZE } from './pack-query';

const DEFAULT_LINE_PAGE_SIZE = 20;

export interface PackTemplatesQuery {
  status?: string;
  page: number;
  size: number;
}

export interface PackLinesQuery {
  scheme?: string;
  /** `yyyy-MM-dd` from the date input. The platform uses today when there is none. */
  asOf?: string;
  page: number;
  size: number;
}

/** A status the platform would refuse is dropped rather than sent. */
export function parsePackTemplatesQuery(params: URLSearchParams): PackTemplatesQuery {
  const query: PackTemplatesQuery = { ...parsePaging(params, DEFAULT_PACK_PAGE_SIZE) };
  const status = CHART_TEMPLATE_STATUSES.find(({ value }) => value === params.get('status'));
  if (status) query.status = status.value;
  return query;
}

/** A scheme or date the platform would refuse is dropped rather than sent. */
export function parsePackLinesQuery(params: URLSearchParams): PackLinesQuery {
  const query: PackLinesQuery = { ...parsePaging(params, DEFAULT_LINE_PAGE_SIZE) };
  const scheme = CLASSIFICATION_SCHEMES.find(({ value }) => value === params.get('scheme'));
  if (scheme) query.scheme = scheme.value;
  const asOf = params.get('as_of') ?? '';
  if (isoToBusinessDate(asOf) !== null) query.asOf = asOf;
  return query;
}

const TEMPLATES = '/api/v1/platform/chart-templates';

export function packTemplatesApiPath(packId: string, query: PackTemplatesQuery): string {
  return `${TEMPLATES}${toQueryString({ pack_id: packId, ...query })}`;
}

export function packTemplateApiPath(templateId: string): string {
  return `${TEMPLATES}/${templateId}`;
}

export function packTemplateAccountsApiPath(
  templateId: string,
  { page, size }: { page: number; size: number },
): string {
  return `${packTemplateApiPath(templateId)}/accounts${toQueryString({ page, size })}`;
}

export function packLinesApiPath(packId: string, query: PackLinesQuery): string {
  return `/api/v1/platform/reporting-lines${toQueryString({
    pack_id: packId,
    scheme: query.scheme,
    as_of: query.asOf === undefined ? undefined : (isoToBusinessDate(query.asOf) ?? undefined),
    page: query.page,
    size: query.size,
  })}`;
}

/** The pack record's pages in the app. */
export const packPath = (packId: string) => `/platform-admin/regulatory-packs/${packId}`;
