import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { chequeOfPayout } from './written-cheque-service';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const payout = { id: 'p1', channel: 'CHEQUE', memberId: 'm1' } as const;

beforeEach(() => {
  apiGet.mockReset();
});

describe('the cheque of a payout', () => {
  it('is the one written for it', async () => {
    const cheque = { id: 'c1', payoutId: 'p1' };
    apiGet.mockResolvedValue({ items: [{ id: 'c0', payoutId: 'p0' }, cheque] });
    await expect(chequeOfPayout(payout)).resolves.toEqual({ ok: true, value: cheque });
  });

  it('is none for another way to pay, and nothing is read', async () => {
    await expect(chequeOfPayout({ ...payout, channel: 'CASH' })).resolves.toEqual({
      ok: true,
      value: null,
    });
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('is not taken for none when the read fails', async () => {
    apiGet.mockRejectedValue(new BackendApiError(503, {}));
    await expect(chequeOfPayout(payout)).resolves.toMatchObject({ ok: false });
  });
});
