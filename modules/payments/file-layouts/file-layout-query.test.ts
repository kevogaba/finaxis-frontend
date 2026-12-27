import { describe, expect, it } from 'vitest';
import { layoutListApiPath, parseLayoutQuery } from './file-layout-query';

const path = (query: string) => layoutListApiPath(parseLayoutQuery(new URLSearchParams(query)));

describe('the file layout list’s query', () => {
  it('sends the use, the status and the page', () => {
    expect(path('kind=PAYOUT_BATCH&status=RETIRED&page=2')).toBe(
      '/api/v1/tenant/payment-file-profiles?kind=PAYOUT_BATCH&status=RETIRED&page=2&size=20',
    );
  });

  it('drops what the platform would refuse', () => {
    expect(path('kind=OTHER&status=CLOSED')).toBe(
      '/api/v1/tenant/payment-file-profiles?page=0&size=20',
    );
  });
});
