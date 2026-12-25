import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendProfile } from '@/auth/context.types';

vi.mock('server-only', () => ({}));
const { apiGet, getBranchIndexResult } = vi.hoisted(() => ({
  apiGet:
    vi.fn<(path: string, schema: { parse: (body: unknown) => unknown }) => Promise<unknown>>(),
  getBranchIndexResult: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('@/lib/api/lookups', () => ({ getBranchIndexResult }));
vi.mock('@/lib/api/load', () => ({
  load: (read: Promise<unknown>) =>
    read.then(
      (value) => ({ ok: true, value }),
      () => ({ ok: false }),
    ),
}));

const { applicationChoices, getCaptureOptions } = await import('./application-choices');

const profile = { permissions: [], branches: [] } as unknown as BackendProfile;
const answer = (body: Record<string, unknown>) => {
  apiGet.mockImplementation((_path, schema) =>
    Promise.resolve(
      schema.parse({
        member_types: ['GROUP', 'INDIVIDUAL'],
        languages: ['en', 'sw'],
        default_language: 'en',
        blocked_by: [],
        ...body,
      }),
    ),
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  getBranchIndexResult.mockResolvedValue({ entries: new Map(), capped: false });
});

describe('getCaptureOptions', () => {
  it('reads what an application can be started with', async () => {
    answer({ blocked_by: ['member.bylaw_version_missing'] });
    await expect(getCaptureOptions()).resolves.toEqual({
      memberTypes: ['GROUP', 'INDIVIDUAL'],
      languages: ['en', 'sw'],
      defaultLanguage: 'en',
      blockedBy: ['member.bylaw_version_missing'],
    });
    expect(apiGet).toHaveBeenCalledWith('/api/v1/members/capture-options', expect.anything());
  });
});

describe('applicationChoices', () => {
  it('offers the languages the platform accepts, and the one already chosen', async () => {
    answer({});
    const { languages } = await applicationChoices(profile, { language: 'fr' });
    expect(languages.map(({ value }) => value)).toEqual(expect.arrayContaining(['en', 'sw', 'fr']));
  });

  it('offers English, which is always accepted, when they can’t be read', async () => {
    apiGet.mockRejectedValue(new Error('down'));
    const { languages } = await applicationChoices(profile, { language: 'sw' });
    expect(languages.map(({ value }) => value).sort()).toEqual(['en', 'sw']);
  });
});
