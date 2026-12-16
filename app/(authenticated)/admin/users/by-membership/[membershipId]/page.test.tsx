import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMembership, notFound, redirect } = vi.hoisted(() => ({
  getMembership: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));
vi.mock('next/navigation', () => ({ notFound, redirect, unstable_rethrow: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/modules/administration/users/user-service', () => ({ getMembership }));

const { BackendApiError } = await import('@/auth/backend-api');
const { default: ByMembershipPage } = await import('./page');

const ID = '08000000-0000-4000-8000-000000000002';
const page = (membershipId: string) =>
  ByMembershipPage({ params: Promise.resolve({ membershipId }) });

describe('by-membership page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends a membership to its user record', async () => {
    getMembership.mockResolvedValueOnce({ userId: 'user-9' });
    await expect(page(ID)).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/admin/users/user-9');
  });

  it('is not found for a malformed id, before any read', async () => {
    await expect(page('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getMembership).not.toHaveBeenCalled();
  });

  it('is not found only when the platform says the membership does not exist', async () => {
    getMembership.mockRejectedValueOnce(new BackendApiError(404, { code: 'resource_not_found' }));
    await expect(page(ID)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows an error, not a 404, when the read itself fails', async () => {
    getMembership.mockRejectedValueOnce(new Error('network down'));
    const result = await page(ID);
    expect(notFound).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(result).toMatchObject({ props: { problem: { code: null } } });
  });
});
