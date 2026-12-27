import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  unstable_rethrow: () => undefined,
}));

const service = await import('./tolerance-service');

const ROW = {
  id: 'eb000000-0000-4000-8000-000000000001',
  currency_code: null,
  band_bps: 50,
  max_rate_age_days: 3,
  status: 'APPROVED',
  proposed_by: 'd1000000-0000-4000-8000-000000000001',
  proposed_at: '2026-09-04T06:00:00Z',
  decided_by: 'd1000000-0000-4000-8000-000000000002',
  decided_at: '2026-09-04T07:00:00Z',
  decision_reason: null,
  retired_by: null,
  retired_at: null,
  retirement_reason: null,
};
const answer = (total: number) => {
  apiGet.mockImplementation((_path: string, schema: z.ZodType) =>
    Promise.resolve().then(() =>
      schema.parse({
        items: [ROW],
        page: {
          number: 0,
          size: 100,
          total_items: total,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
      }),
    ),
  );
};

beforeEach(() => {
  apiGet.mockReset();
});

describe('readApprovedTolerances', () => {
  it('reads every tolerance in force in one page', async () => {
    answer(1);
    expect(await service.readApprovedTolerances()).toMatchObject({
      known: true,
      tolerances: [{ currencyCode: null, bandBps: 50 }],
    });
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/accounting/exchange-rate-tolerances?status=APPROVED&page=0&size=100',
    );
  });

  it('is unknown when there are more, or the read failed', async () => {
    answer(101);
    expect(await service.readApprovedTolerances()).toEqual({ known: false });
    apiGet.mockRejectedValue(new Error('down'));
    expect(await service.readApprovedTolerances()).toEqual({ known: false });
  });
});

describe('getTolerance', () => {
  it('refuses a malformed id without a request', async () => {
    await expect(service.getTolerance('nope')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
