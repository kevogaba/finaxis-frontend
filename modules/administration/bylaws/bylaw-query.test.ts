import { describe, expect, it } from 'vitest';
import { bylawListApiPath, parseBylawListQuery } from './bylaw-query';

describe('by-law list query', () => {
  it('starts on the first page of ten, with no filter', () => {
    expect(parseBylawListQuery(new URLSearchParams())).toEqual({ page: 0, size: 10 });
  });

  it('reads the status and the page, and drops a status it does not know', () => {
    expect(parseBylawListQuery(new URLSearchParams('status=SUPERSEDED&page=2&size=20'))).toEqual({
      status: 'SUPERSEDED',
      page: 2,
      size: 20,
    });
    expect(parseBylawListQuery(new URLSearchParams('status=DRAFT'))).toEqual({ page: 0, size: 10 });
  });

  it('builds the platform path', () => {
    expect(bylawListApiPath({ status: 'PENDING', page: 1, size: 10 })).toBe(
      '/api/v1/tenant/bylaws?status=PENDING&page=1&size=10',
    );
  });
});
