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

const service = await import('./rate-service');

const RATE = {
  id: 'ea000000-0000-4000-8000-000000000001',
  currency_code: 'USD',
  functional_currency_code: 'KES',
  rate_type: 'DAILY',
  rate_date: '04-09-2026',
  rate: '129.5000000000',
  source: 'MANUAL',
  status: 'APPROVED',
  proposed_by: 'd1000000-0000-4000-8000-000000000001',
  proposed_at: '2026-09-04T06:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  superseded_by_rate_id: null,
  revoked_by: null,
  revoked_at: null,
  revocation_reason: null,
  row_version: 1,
};

function answer(items: unknown[]) {
  apiGet.mockImplementation((_path: string, schema: z.ZodType) =>
    Promise.resolve().then(() =>
      schema.parse({
        items,
        page: {
          number: 0,
          size: 1,
          total_items: items.length,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
      }),
    ),
  );
}
const NOBODY = { permissions: [], tenantPermissions: [] };
const KEY = { currencyCode: 'USD', rateType: 'DAILY', rateDate: '04-09-2026' };

beforeEach(() => {
  apiGet.mockReset();
});

describe('findRateInForce', () => {
  it('narrows the list to the one approved rate for the key', async () => {
    answer([RATE]);
    expect(await service.findRateInForce(KEY)).toMatchObject({
      known: true,
      rate: { rate: '129.5000000000' },
    });
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/accounting/exchange-rates?currency_code=USD&rate_type=DAILY&status=APPROVED&from=04-09-2026&to=04-09-2026&page=0&size=1',
    );
  });

  it('tells no approved rate from a read that failed', async () => {
    answer([]);
    expect(await service.findRateInForce(KEY)).toEqual({ known: true, rate: null });
    apiGet.mockRejectedValue(new Error('down'));
    expect(await service.findRateInForce(KEY)).toEqual({ known: false });
  });
});

describe('getExchangeRate', () => {
  it('refuses a malformed id without a request', async () => {
    await expect(service.getExchangeRate('nope')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});

describe('functionalCurrencyForRates', () => {
  it('reads it from an existing rate for a holder without the settings', async () => {
    answer([RATE]);
    expect(await service.functionalCurrencyForRates(NOBODY)).toBe('KES');
  });

  it('is unknown before the first rate', async () => {
    answer([]);
    expect(await service.functionalCurrencyForRates(NOBODY)).toBeNull();
  });
});
