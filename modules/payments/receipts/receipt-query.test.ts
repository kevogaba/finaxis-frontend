import { describe, expect, it } from 'vitest';
import { isFiltered, parseReceiptQuery, receiptListApiPath } from './receipt-query';

const BRANCH = '5f000000-0000-4000-8000-000000000001';

describe('the receipts query', () => {
  it('sends what the platform takes, with its dates', () => {
    const query = parseReceiptQuery(
      new URLSearchParams({
        ...{ receipt_number: ' R00000102 ', channel: 'CASH', status: 'ALLOCATED' },
        ...{ branch_id: BRANCH, from: '2026-09-01', to: '2026-09-07', page: '1' },
      }),
    );
    expect(isFiltered(query)).toBe(true);
    expect(receiptListApiPath(query)).toBe(
      `/api/v1/receipts?receipt_number=R00000102&channel=CASH&status=ALLOCATED&branch_id=${BRANCH}&from=01-09-2026&to=07-09-2026&page=1&size=20`,
    );
  });

  it('drops what it does not', () => {
    const query = parseReceiptQuery(
      new URLSearchParams({
        ...{ receipt_number: 'R'.repeat(41), channel: 'cash', status: 'OPEN' },
        ...{ branch_id: '../x', from: '2026-02-30', to: 'x' },
      }),
    );
    expect(isFiltered(query)).toBe(false);
    expect(receiptListApiPath(query)).toBe('/api/v1/receipts?page=0&size=20');
  });
});
