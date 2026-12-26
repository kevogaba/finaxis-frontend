import { describe, expect, it } from 'vitest';
import { parseSwitchRequestListQuery, switchRequestListApiPath } from './switch-request-query';

describe('switch-off request list query', () => {
  it('starts on the first page of ten, with no filter', () => {
    expect(parseSwitchRequestListQuery(new URLSearchParams())).toEqual({ page: 0, size: 10 });
  });

  it('reads the status and the page, and drops a status it does not know', () => {
    expect(parseSwitchRequestListQuery(new URLSearchParams('status=PENDING&page=1'))).toEqual({
      status: 'PENDING',
      page: 1,
      size: 10,
    });
    expect(parseSwitchRequestListQuery(new URLSearchParams('status=OFF'))).toEqual({
      page: 0,
      size: 10,
    });
  });

  it('builds the platform path', () => {
    expect(switchRequestListApiPath({ status: 'PENDING', page: 1, size: 10 })).toBe(
      '/api/v1/tenant/maker-checker-switch-requests?status=PENDING&page=1&size=10',
    );
  });
});
