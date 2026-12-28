import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROPRIATION_ID } from './appropriation-fixtures';

vi.mock('server-only', () => ({}));
const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (path: unknown) => apiGet(path) as unknown,
  apiGetFresh: (path: unknown) => apiGet(path) as unknown,
}));

const service = await import('./appropriation-service');
const { parseAppropriationListQuery } = await import('./appropriation-query');

describe('appropriation service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists a page with a known status and drops an unknown one', async () => {
    await service.listAppropriations(
      parseAppropriationListQuery(new URLSearchParams('status=POSTED&page=1')),
    );
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/surplus-appropriations?status=POSTED&page=1&size=10',
    );
    expect(parseAppropriationListQuery(new URLSearchParams('status=NOPE'))).toEqual({
      page: 0,
      size: 10,
    });
  });

  it('reads one, and refuses a malformed id', async () => {
    await service.getAppropriation(APPROPRIATION_ID);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/surplus-appropriations/${APPROPRIATION_ID}`,
    );
    await expect(service.getAppropriation('../users')).rejects.toThrow();
  });

  it('knows the not-found code', () => {
    expect(service.isAppropriationNotFound('accounting.appropriation_not_found')).toBe(true);
    expect(service.isAppropriationNotFound('forbidden')).toBe(false);
  });
});
