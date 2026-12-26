import { describe, expect, it } from 'vitest';
import { exitQueuePath, parseExitQuery } from './exit-query';

const parsed = (query: string) => parseExitQuery(new URLSearchParams(query));

describe('the exits of the society', () => {
  it('are the open ones unless the address says otherwise', () => {
    expect(parsed('')).toEqual({ status: 'REQUESTED', page: 0, size: 20 });
    expect(parsed('status=COMPLETED&kind=DECEASED&page=2')).toEqual({
      status: 'COMPLETED',
      kind: 'DECEASED',
      page: 2,
      size: 20,
    });
    expect(parsed('status=NO&kind=NO&waiting=NO')).toEqual(parsed(''));
  });

  it('can be those whose withdrawal waits', () => {
    expect(exitQueuePath(parsed('waiting=withdrawal'))).toBe(
      '/api/v1/member-exits?status=REQUESTED&withdrawal_pending=true&page=0&size=20',
    );
    expect(exitQueuePath(parsed('kind=VOLUNTARY'))).toBe(
      '/api/v1/member-exits?status=REQUESTED&kind=VOLUNTARY&page=0&size=20',
    );
  });

  it('are never both closed and waiting', () => {
    expect(parsed('status=COMPLETED&waiting=withdrawal')).toEqual(parsed('status=COMPLETED'));
  });
});
