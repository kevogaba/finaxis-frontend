import { describe, expect, it } from 'vitest';
import { parseStatusQuery, statusQueuePath } from './status-query';

describe('the queue of status changes', () => {
  it('shows what waits, unless the address says otherwise', () => {
    expect(parseStatusQuery(new URLSearchParams())).toEqual({
      status: 'PENDING',
      page: 0,
      size: 20,
    });
    expect(parseStatusQuery(new URLSearchParams('status=REJECTED&kind=LIFT&page=2'))).toEqual({
      status: 'REJECTED',
      kind: 'LIFT',
      page: 2,
      size: 20,
    });
    expect(parseStatusQuery(new URLSearchParams('status=GONE&kind=EXIT'))).toEqual({
      status: 'PENDING',
      page: 0,
      size: 20,
    });
  });

  it('asks the platform for one page', () => {
    expect(statusQueuePath({ status: 'PENDING', kind: 'SUSPEND', page: 0, size: 10 })).toBe(
      '/api/v1/member-status-requests?status=PENDING&kind=SUSPEND&page=0&size=10',
    );
  });
});
