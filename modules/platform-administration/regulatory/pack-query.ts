import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import {
  PACK_STATUSES,
  PACK_VERSION_STATUSES,
  type PackStatus,
  type PackVersionStatus,
} from './pack-contract';

/** The pack list's and the version list's page size when the URL names none (`PAGE_SIZES`). */
export const DEFAULT_PACK_PAGE_SIZE = 10;

const MARKET_SHAPE = /^[A-Z]{2}$/;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The pack list's query, parsed from the URL: a market, a status and the page. */
export interface PackListQuery {
  market?: string;
  status?: PackStatus;
  page: number;
  size: number;
}

/** A pack version list's query, parsed from the URL: a status and the page. */
export interface PackVersionListQuery {
  status?: PackVersionStatus;
  page: number;
  size: number;
}

/** A market or status the platform would refuse is dropped rather than sent. */
export function parsePackListQuery(params: URLSearchParams): PackListQuery {
  const query: PackListQuery = { ...parsePaging(params, DEFAULT_PACK_PAGE_SIZE) };
  const market = params.get('market_code');
  if (market !== null && MARKET_SHAPE.test(market)) query.market = market;
  const status = PACK_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export function parsePackVersionListQuery(params: URLSearchParams): PackVersionListQuery {
  const query: PackVersionListQuery = { ...parsePaging(params, DEFAULT_PACK_PAGE_SIZE) };
  const status = PACK_VERSION_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

/** A path id the platform can read; anything else is refused before any read (rule 7). */
export function isPackId(value: string): boolean {
  return UUID_SHAPE.test(value);
}

export function packListApiPath(query: PackListQuery): string {
  return `/api/v1/platform/regulatory-packs${toQueryString({
    market_code: query.market,
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
}

export function packApiPath(packId: string): string {
  return `/api/v1/platform/regulatory-packs/${packId}`;
}

export function packVersionListApiPath(packId: string, query: PackVersionListQuery): string {
  return `${packApiPath(packId)}/versions${toQueryString({
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
}

export function packVersionApiPath(packId: string, versionId: string): string {
  return `${packApiPath(packId)}/versions/${versionId}`;
}

/** The diff against the version's predecessor (the platform's default baseline). */
export function packVersionDiffApiPath(packId: string, versionId: string): string {
  return `${packVersionApiPath(packId, versionId)}/diff`;
}
