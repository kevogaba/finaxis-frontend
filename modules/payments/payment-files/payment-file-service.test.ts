import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { readProgress } from './payment-file-service';

const { listPayouts } = vi.hoisted(() => ({ listPayouts: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('../payouts/payout-service', () => ({ listPayouts }));

const COUNTS: Record<string, number> = { APPROVED: 1, ISSUED: 2, CONFIRMED: 3, FAILED: 4 };

beforeEach(() => {
  listPayouts.mockReset();
  listPayouts.mockImplementation(({ status }: { status: string }) =>
    Promise.resolve({ items: [], page: { totalItems: COUNTS[status] } }),
  );
});

describe('readProgress', () => {
  it('counts the payouts of a file by where they stand', async () => {
    await expect(readProgress('f1')).resolves.toEqual({
      ok: true,
      value: { waiting: 1, sent: 2, paid: 3, failed: 4 },
    });
  });

  it('keeps the failure of a read, for the page to show', async () => {
    listPayouts.mockRejectedValueOnce(new BackendApiError(503, {}));
    await expect(readProgress('f1')).resolves.toMatchObject({ ok: false });
  });
});
