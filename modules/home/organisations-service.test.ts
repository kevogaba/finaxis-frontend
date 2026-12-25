import { beforeEach, describe, expect, it, vi } from 'vitest';

const { discoverOrganisations, PLATFORM_ID } = vi.hoisted(() => ({
  discoverOrganisations: vi.fn(),
  PLATFORM_ID: '14e10000-0000-4000-8000-0000000000dd',
}));
vi.mock('@/config/env.server', () => ({ serverEnv: { PLATFORM_ORGANISATION_ID: PLATFORM_ID } }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/context-service', () => ({ discoverOrganisations }));

const { readOrganisationAccess } = await import('./organisations-service');

const CURRENT = '14e10000-0000-4000-8000-0000000000bb';
const current = { organisation_id: CURRENT, display_name: 'Greenfield SACCO' };
const other = { organisation_id: '14e10000-0000-4000-8000-0000000000cc', display_name: 'Umoja' };
const platform = {
  organisation_id: PLATFORM_ID,
  display_name: 'Finaxis Platform',
};
const page = (items: unknown[], hasNext = false) => ({ items, page: { has_next: hasNext } });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('readOrganisationAccess', () => {
  it('finds nowhere else for a member of one organisation', async () => {
    discoverOrganisations.mockResolvedValue(page([current]));
    await expect(readOrganisationAccess(CURRENT)).resolves.toEqual({
      platform: null,
      hasOthers: false,
    });
  });

  it('finds another society without offering the platform', async () => {
    discoverOrganisations.mockResolvedValue(page([current, other]));
    await expect(readOrganisationAccess(CURRENT)).resolves.toEqual({
      platform: null,
      hasOthers: true,
    });
  });

  it('reads past a page whose rows were filtered out', async () => {
    discoverOrganisations
      .mockResolvedValueOnce(page([], true))
      .mockResolvedValueOnce(page([current, platform]));
    await expect(readOrganisationAccess(CURRENT)).resolves.toEqual({
      platform: 'Finaxis Platform',
      hasOthers: true,
    });
  });

  it('stops after four pages', async () => {
    discoverOrganisations.mockResolvedValue(page([current], true));
    await readOrganisationAccess(CURRENT);
    expect(discoverOrganisations).toHaveBeenCalledTimes(4);
  });

  it('offers nothing more when the read fails', async () => {
    discoverOrganisations.mockRejectedValue(new Error('platform down'));
    await expect(readOrganisationAccess(CURRENT)).resolves.toEqual({
      platform: null,
      hasOthers: false,
    });
  });
});
