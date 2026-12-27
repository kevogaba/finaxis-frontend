import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendProfile } from '@/auth/context.types';

const { apiGet, getBranchIndex } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getBranchIndex: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('@/lib/api/lookups', () => ({
  getBranchIndex: () => getBranchIndex() as unknown,
}));

const service = await import('./journal-service');

const ID = '0f000000-0000-4000-8000-000000000001';
const BRANCH_A = '0b100000-0000-4000-8000-00000000000a';
const BRANCH_B = '0b100000-0000-4000-8000-00000000000b';
const BRANCH_C = '0b100000-0000-4000-8000-00000000000c';

const base = {
  cursor: null,
  size: 20,
  status: null,
  branchId: null,
  search: null,
  from: null,
  to: null,
} as const;

describe('manual journal service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists with size only by default', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listManualJournals(base);
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/manual-journals?size=20',
      expect.anything(),
    );
  });

  it('sends cursor, status and the window as wire dates when set', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 40 });
    await service.listManualJournals({
      ...base,
      cursor: ID,
      size: 40,
      status: 'PENDING_APPROVAL',
      from: '2026-09-01',
      to: '2026-09-30',
    });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/manual-journals?cursor=${ID}&size=40&status=PENDING_APPROVAL&from=01-09-2026&to=30-09-2026`,
      expect.anything(),
    );
  });

  it('sends the branch and the search', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listManualJournals({ ...base, branchId: BRANCH_A, search: 'rent' });
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/manual-journals?size=20&branch_id=${BRANCH_A}&q=rent`,
      expect.anything(),
    );
  });

  it('sends one end of the window alone when only one is set', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listManualJournals({ ...base, to: '2026-09-30' });
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/manual-journals?size=20&to=30-09-2026',
      expect.anything(),
    );
  });

  it('reads one journal by a validated id; a malformed id rejects before any request', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getManualJournal(ID);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/manual-journals/${ID}`,
      expect.anything(),
    );
    await expect(service.getManualJournal('../../tenant')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('lists revisions with page and size', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: {} });
    await service.listManualJournalRevisions(ID, { page: 2, size: 10 });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/manual-journals/${ID}/revisions?page=2&size=10`,
      expect.anything(),
    );
  });

  it('recognises the not-found and page-invalid codes', () => {
    expect(service.isJournalNotFound('accounting.manual_journal_not_found')).toBe(true);
    expect(service.isJournalNotFound('resource_not_found')).toBe(true);
    expect(service.isJournalNotFound('forbidden')).toBe(false);
    expect(service.isRevisionPageInvalid('accounting.history_page_invalid')).toBe(true);
    expect(service.isRevisionPageInvalid(null)).toBe(false);
  });

  it('resolves a branch from the profile without reading the branch index', async () => {
    const profile = profileWith({ selected: branch(BRANCH_A, 'Westlands'), assigned: [] });
    const names = await service.resolveBranchNames([BRANCH_A], profile);
    expect(names.get(BRANCH_A)).toBe('Westlands');
    expect(getBranchIndex).not.toHaveBeenCalled();
  });

  it('falls back to the branch index only for an unresolved id', async () => {
    getBranchIndex.mockResolvedValueOnce(
      new Map([[BRANCH_C, { name: 'Mombasa', code: 'MSA', parentId: null, status: 'ACTIVE' }]]),
    );
    const profile = profileWith({
      selected: branch(BRANCH_A, 'Westlands'),
      assigned: [branch(BRANCH_B, 'Nakuru')],
    });
    const names = await service.resolveBranchNames([BRANCH_A, BRANCH_C], profile);
    expect(names.get(BRANCH_A)).toBe('Westlands');
    expect(names.get(BRANCH_C)).toBe('Mombasa');
    expect(getBranchIndex).toHaveBeenCalledTimes(1);
  });

  it('leaves an id that neither source knows out of the map', async () => {
    getBranchIndex.mockResolvedValueOnce(new Map());
    const names = await service.resolveBranchNames(
      [BRANCH_C],
      profileWith({ selected: null, assigned: [] }),
    );
    expect(names.has(BRANCH_C)).toBe(false);
  });
});

const branch = (id: string, name: string) => ({
  id,
  code: name.slice(0, 3),
  name,
  status: 'ACTIVE',
});

function profileWith(input: {
  selected: ReturnType<typeof branch> | null;
  assigned: ReturnType<typeof branch>[];
}): Pick<BackendProfile, 'selected_branch' | 'branches'> {
  return { selected_branch: input.selected, branches: input.assigned };
}
