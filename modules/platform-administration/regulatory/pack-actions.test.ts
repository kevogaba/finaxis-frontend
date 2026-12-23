import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { listPacksForCountry } = await import('./pack-actions');

const packPage = (items: unknown[], hasNext = false) => ({
  items,
  page: {
    number: 0,
    size: 100,
    totalItems: items.length,
    totalPages: 1,
    hasNext,
    hasPrevious: false,
  },
});

// The parsed shape `apiGet` hands the service (the mock bypasses the wire schema).
const KE_PACK = {
  id: '3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b',
  packCode: 'KE-SASRA-NWDT',
  marketCode: 'KE',
  name: 'SASRA non-deposit-taking',
  status: 'ACTIVE',
};

describe('listPacksForCountry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the options named "name (code)" with their codes as values', async () => {
    apiGet.mockResolvedValueOnce(packPage([KE_PACK]));
    await expect(listPacksForCountry('KE')).resolves.toEqual({
      kind: 'ready',
      options: [{ value: 'KE-SASRA-NWDT', label: 'SASRA non-deposit-taking (KE-SASRA-NWDT)' }],
      more: false,
    });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/platform/regulatory-packs?market_code=KE&status=ACTIVE&size=100',
      expect.anything(),
    );
  });

  it('says there are more when the page has a next page', async () => {
    apiGet.mockResolvedValueOnce(packPage([KE_PACK], true));
    await expect(listPacksForCountry('KE')).resolves.toMatchObject({ kind: 'ready', more: true });
  });

  it('answers an empty ready list when the country has no active pack', async () => {
    apiGet.mockResolvedValueOnce(packPage([]));
    await expect(listPacksForCountry('TZ')).resolves.toEqual({
      kind: 'ready',
      options: [],
      more: false,
    });
  });

  it('answers forbidden for a 403 read', async () => {
    apiGet.mockRejectedValueOnce(new BackendApiError(403, { code: 'forbidden' }));
    await expect(listPacksForCountry('KE')).resolves.toEqual({ kind: 'forbidden' });
  });

  it('answers unavailable for any other failure, without leaking its text', async () => {
    apiGet.mockRejectedValueOnce(new BackendApiError(500, { code: 'internal' }));
    await expect(listPacksForCountry('KE')).resolves.toEqual({ kind: 'unavailable' });
    apiGet.mockRejectedValueOnce(new Error('SQL: relation secret_table does not exist'));
    await expect(listPacksForCountry('KE')).resolves.toEqual({ kind: 'unavailable' });
  });

  it('calls nothing for a country code that is not two capital letters', async () => {
    for (const bad of ['ke', 'KEN', 'K', '', 'K1', '../x']) {
      await expect(listPacksForCountry(bad)).resolves.toEqual({ kind: 'unavailable' });
    }
    expect(apiGet).not.toHaveBeenCalled();
  });
});
