import { describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { getAuthorityLimit, listAuthorityLimits } = await import('./authority-limit-service');
const { authorityLimitPageSchema, authorityLimitSchema } =
  await import('./authority-limit-contract');
const { parseAuthorityLimitListQuery } = await import('./authority-limit-query');

const LIMIT_ID = '0195f2a0-1111-7000-8000-000000000001';

describe('authority limit service', () => {
  it('lists one bounded page at the query path, parsed by the page contract', async () => {
    apiGet.mockResolvedValueOnce({ marker: 'parsed' });
    const query = parseAuthorityLimitListQuery(new URLSearchParams('status=PENDING'));

    await expect(listAuthorityLimits(query)).resolves.toEqual({ marker: 'parsed' });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/authority-limits?status=PENDING&page=0&size=10',
      authorityLimitPageSchema,
    );
  });

  it('reads one limit by its id, parsed by the limit contract', async () => {
    apiGet.mockResolvedValueOnce({ marker: 'one' });

    await expect(getAuthorityLimit(LIMIT_ID)).resolves.toEqual({ marker: 'one' });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/authority-limits/${LIMIT_ID}`,
      authorityLimitSchema,
    );
  });

  it('never sends a malformed limit id to the backend', async () => {
    apiGet.mockClear();
    await expect(getAuthorityLimit('not-a-uuid')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
