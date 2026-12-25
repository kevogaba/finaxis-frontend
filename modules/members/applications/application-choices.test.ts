import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendProfile } from '@/auth/context.types';

vi.mock('server-only', () => ({}));
const { latestBylawVersion, getBusinessDate } = vi.hoisted(() => ({
  latestBylawVersion: vi.fn(),
  getBusinessDate: vi.fn(),
}));
vi.mock('@/modules/administration/bylaws/bylaw-service', () => ({ latestBylawVersion }));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate,
}));
vi.mock('@/lib/api/lookups', () => ({ getBranchIndexResult: vi.fn() }));
vi.mock('@/modules/administration/regulatory-profile/profile-service', () => ({
  getRegulatoryProfile: vi.fn(),
}));
vi.mock('@/lib/api/load', () => ({
  load: (read: Promise<unknown>) =>
    read.then(
      (value) => ({ ok: true, value }),
      () => ({ ok: false }),
    ),
}));
vi.mock('@/auth/permissions', () => ({
  permissionHolder: (profile: unknown) => profile,
  canTenantWide: () => true,
}));

const { startTypes } = await import('./application-choices');

const types = async () =>
  (await startTypes({} as unknown as BackendProfile)).map(({ value }) => value);

beforeEach(() => {
  latestBylawVersion.mockResolvedValue({
    parameters: { allowedMemberTypes: ['CORPORATE'] },
    effectiveFrom: '01-07-2020',
  });
});

describe('startTypes', () => {
  it('offers what the by-laws in force on the business date admit', async () => {
    getBusinessDate.mockResolvedValue({ date: '01-07-2020' });
    expect(await types()).toEqual(['CORPORATE']);
  });

  it('offers every type when the business date can’t be read', async () => {
    getBusinessDate.mockRejectedValue(new Error('forbidden'));
    expect(await types()).toEqual(['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE']);
  });
});
