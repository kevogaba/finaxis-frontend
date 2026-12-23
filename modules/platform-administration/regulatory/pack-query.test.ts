import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PACK_PAGE_SIZE,
  isPackId,
  packListApiPath,
  packVersionDiffApiPath,
  packVersionListApiPath,
  parsePackListQuery,
  parsePackVersionListQuery,
} from './pack-query';

const PACK_ID = '18000000-0000-4000-8000-000000000004';
const VERSION_ID = '18100000-0000-4000-8000-000000000402';

describe('parsePackListQuery', () => {
  it('reads a market, a status and the page, and drops a value the platform would refuse', () => {
    expect(
      parsePackListQuery(new URLSearchParams('market_code=KE&status=RETIRED&page=2&size=20')),
    ).toEqual({ market: 'KE', status: 'RETIRED', page: 2, size: 20 });

    expect(parsePackListQuery(new URLSearchParams('market_code=ke&status=DRAFT&size=7'))).toEqual({
      page: 0,
      size: DEFAULT_PACK_PAGE_SIZE,
    });
  });
});

describe('parsePackVersionListQuery', () => {
  it('reads a version status and drops an unknown one', () => {
    expect(parsePackVersionListQuery(new URLSearchParams('status=SUPERSEDED&page=1'))).toEqual({
      status: 'SUPERSEDED',
      page: 1,
      size: DEFAULT_PACK_PAGE_SIZE,
    });
    expect(parsePackVersionListQuery(new URLSearchParams('status=ACTIVE'))).toEqual({
      page: 0,
      size: DEFAULT_PACK_PAGE_SIZE,
    });
  });
});

describe('isPackId', () => {
  it('accepts a UUID and refuses anything else before any read', () => {
    expect(isPackId(PACK_ID)).toBe(true);
    expect(isPackId('not-a-uuid')).toBe(false);
  });
});

describe('API paths', () => {
  it('builds the list, the version list and the diff paths with their filters', () => {
    expect(packListApiPath({ market: 'KE', status: 'ACTIVE', page: 0, size: 10 })).toBe(
      '/api/v1/platform/regulatory-packs?market_code=KE&status=ACTIVE&page=0&size=10',
    );
    expect(packVersionListApiPath(PACK_ID, { status: 'DRAFT', page: 0, size: 10 })).toBe(
      `/api/v1/platform/regulatory-packs/${PACK_ID}/versions?status=DRAFT&page=0&size=10`,
    );
    expect(packVersionDiffApiPath(PACK_ID, VERSION_ID)).toBe(
      `/api/v1/platform/regulatory-packs/${PACK_ID}/versions/${VERSION_ID}/diff`,
    );
  });
});
