import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiSearch, getCurrentContextProfile, getBranchIndex, redirect } = vi.hoisted(() => ({
  apiSearch: vi.fn(),
  getCurrentContextProfile: vi.fn(),
  getBranchIndex: vi.fn(),
  redirect: vi.fn((path: string): never => {
    throw Object.assign(new Error('NEXT_REDIRECT'), {
      digest: `NEXT_REDIRECT;replace;${path};307;`,
    });
  }),
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiSearch }));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('@/lib/api/lookups', () => ({ getBranchIndex }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect,
}));

const { searchMembers } = await import('./search-actions');

const ORG = 'org-1';
const BRANCH = '22222222-2222-4222-8222-222222222222';
const VALUES = { by: 'name', identifierType: 'NATIONAL_ID', value: 'sample' } as const;
const MEMBER = {
  id: '1e000000-0000-4000-8000-000000000001',
  memberNumber: 'GF-000001',
  memberType: 'INDIVIDUAL',
  status: 'ACTIVE',
  homeBranchId: BRANCH,
  displayName: 'Achieng Sample',
  rowVersion: 3,
};
const answer = (items: unknown[], number = 0, totalItems = items.length, totalPages = 1) => ({
  items,
  page: { number, size: 20, totalItems, totalPages, hasNext: false, hasPrevious: number > 0 },
});
const refused = (status: number, code: string, requestId: string | null = null) =>
  new BackendApiError(status, { code, requestId });

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    context: { organization: { id: ORG } },
  });
  getBranchIndex.mockResolvedValue(new Map([[BRANCH, { name: 'Westlands' }]]));
});

describe('searchMembers', () => {
  it('sends one criterion and names each member’s branch', async () => {
    apiSearch.mockResolvedValueOnce(answer([MEMBER]));

    await expect(searchMembers(ORG, VALUES, 0)).resolves.toMatchObject({
      kind: 'found',
      rows: [{ member: { displayName: 'Achieng Sample' }, branch: 'Westlands' }],
      page: { totalItems: 1 },
    });
    expect(apiSearch).toHaveBeenCalledWith(
      '/api/v1/members/search',
      { name: 'sample', page: 0, size: 20 },
      expect.anything(),
    );
  });

  it('falls back to a short id for a branch it cannot name', async () => {
    getBranchIndex.mockResolvedValue(new Map());
    apiSearch.mockResolvedValueOnce(answer([MEMBER]));
    await expect(searchMembers(ORG, VALUES, 0)).resolves.toMatchObject({
      rows: [{ branch: expect.stringMatching(/^Branch /) as string }],
    });
  });

  it('reads the last page when the asked one has emptied', async () => {
    apiSearch
      .mockResolvedValueOnce(answer([], 3, 21, 2))
      .mockResolvedValueOnce(answer([MEMBER], 1, 21, 2));
    await expect(searchMembers(ORG, VALUES, 3)).resolves.toMatchObject({
      kind: 'found',
      page: { number: 1 },
    });
    expect(apiSearch).toHaveBeenLastCalledWith(
      expect.any(String),
      { name: 'sample', page: 1, size: 20 },
      expect.anything(),
    );
  });

  it('refuses values the form would not send, without a request', async () => {
    await expect(searchMembers(ORG, { ...VALUES, value: 'ab' }, 0)).resolves.toEqual({
      kind: 'refused',
      field: 'value',
      message: 'Enter at least 3 characters of the name.',
    });
    for (const page of [-1, 1.5, Number.NaN]) {
      await expect(searchMembers(ORG, VALUES, page)).resolves.toMatchObject({ kind: 'refused' });
    }
    expect(apiSearch).not.toHaveBeenCalled();
  });

  it('never searches another institution than the page was opened for', async () => {
    getCurrentContextProfile.mockResolvedValue({
      kind: 'resolved',
      context: { organization: { id: 'org-2' } },
    });
    await expect(searchMembers(ORG, VALUES, 0)).resolves.toMatchObject({
      kind: 'refused',
      field: null,
      message: 'You switched organisation in another tab. Reload this page and try again.',
    });
    expect(apiSearch).not.toHaveBeenCalled();
  });

  it('goes to context selection when the context or the session is gone', async () => {
    getCurrentContextProfile.mockResolvedValue({
      kind: 'redirect-to-context-selection',
      reason: 'invalid-context',
    });
    await expect(searchMembers(ORG, VALUES, 0)).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/select-context');
    expect(apiSearch).not.toHaveBeenCalled();
  });

  it('puts a value that is not valid for its type at its field', async () => {
    apiSearch.mockRejectedValueOnce(refused(422, 'member.identifier_invalid'));
    await expect(
      searchMembers(ORG, { by: 'identifier', identifierType: 'PHONE', value: '+254700000101' }, 0),
    ).resolves.toEqual({
      kind: 'refused',
      field: 'value',
      message: "This can't be a phone number. Check it and search again.",
    });
  });

  it('says to wait a minute after too many searches', async () => {
    apiSearch.mockRejectedValueOnce(refused(429, 'rate_limit_exceeded'));
    await expect(searchMembers(ORG, VALUES, 0)).resolves.toEqual({
      kind: 'refused',
      field: null,
      message: 'Too many searches. Wait a minute, then search again.',
    });
  });

  it('says when identity numbers cannot be searched because the data key is unavailable', async () => {
    apiSearch.mockRejectedValueOnce(refused(409, 'data_keys.unavailable'));
    await expect(searchMembers(ORG, VALUES, 0)).resolves.toMatchObject({
      field: null,
      message: expect.stringMatching(/^Identity numbers and contacts can't be searched/) as string,
    });
  });

  it('answers any other failure with its reference, and never the platform’s text', async () => {
    apiSearch.mockRejectedValueOnce(refused(403, 'forbidden', 'req-9'));
    const outcome = await searchMembers(ORG, VALUES, 0);
    expect(outcome).toMatchObject({ kind: 'refused', field: null });
    expect(outcome.kind === 'refused' && outcome.message).toMatch(/Reference: req-9$/);
  });

  it('sends a person whose session ended to sign in', async () => {
    apiSearch.mockRejectedValueOnce(new BackendApiError(401));
    await expect(searchMembers(ORG, VALUES, 0)).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/login?reason=session_expired');
  });
});
