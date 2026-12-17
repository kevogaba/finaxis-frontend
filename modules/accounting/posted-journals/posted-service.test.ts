import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendProfile } from '@/auth/context.types';

const { apiGet, getBranchIndex, memo } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getBranchIndex: vi.fn(),
  memo: new Map<string, unknown>(),
}));

vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('@/lib/api/lookups', () => ({
  getBranchIndex: () => getBranchIndex() as unknown,
}));
vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => {
    try {
      return { ok: true, value: await promise };
    } catch (error) {
      return { ok: false, problem: error };
    }
  },
}));
// React's cache is a passthrough outside a server render, so one read per request cannot be seen.
// This stand-in memoises per call site and argument; `memo` is cleared before each test.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  let site = 0;
  return {
    ...actual,
    cache: <T extends (id: string) => unknown>(fn: T) => {
      const index = site;
      site += 1;
      return ((id: string) => {
        const key = `${index}:${id}`;
        if (!memo.has(key)) memo.set(key, fn(id));
        return memo.get(key);
      }) as T;
    },
  };
});

const service = await import('./posted-service');

const ID = '0f000000-0000-4000-8000-000000000001';
const OTHER = '0f000000-0000-4000-8000-000000000002';
const BRANCH_A = '0b100000-0000-4000-8000-00000000000a';
const BRANCH_B = '0b100000-0000-4000-8000-00000000000b';
const BRANCH_C = '0b100000-0000-4000-8000-00000000000c';
const BRANCH_D = '0b100000-0000-4000-8000-00000000000d';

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

const indexEntry = (name: string) => ({
  name,
  code: name.slice(0, 3),
  parentId: null,
  status: 'ACTIVE',
});

const window = { from: '2026-09-01', to: '2026-09-30' } as const;

describe('posted journal service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memo.clear();
  });

  it('sends from and to as wire dates and size always; branch_id and cursor only when set', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listPostedJournals({ ...window, branchId: null, cursor: null, size: 20 });
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/journals?from=01-09-2026&to=30-09-2026&size=20',
      expect.anything(),
    );

    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 40 });
    await service.listPostedJournals({
      ...window,
      branchId: BRANCH_A,
      cursor: `2026-09-07.${ID}`,
      size: 40,
    });
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/journals?from=01-09-2026&to=30-09-2026&branch_id=${BRANCH_A}&cursor=2026-09-07.${ID}&size=40`,
      expect.anything(),
    );
  });

  it('drops a malformed cursor before the request', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listPostedJournals({ ...window, branchId: null, cursor: 'abc', size: 20 });
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/journals?from=01-09-2026&to=30-09-2026&size=20',
      expect.anything(),
    );
  });

  it('reads one journal by a validated id; a malformed id rejects before any request', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getPostedJournal(ID);
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/accounting/journals/${ID}`, expect.anything());
    await expect(service.getPostedJournal('../../tenant')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('reads by number; 01 rejects before any request', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getPostedJournalByNumber('1001');
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/journals/by-number/1001',
      expect.anything(),
    );
    await expect(service.getPostedJournalByNumber('01')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('reads the lineage once per request (cache)', async () => {
    apiGet.mockResolvedValue({});
    await service.getJournalLineage(OTHER);
    await service.getJournalLineage(OTHER);
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/journals/${OTHER}/lineage`,
      expect.anything(),
    );
  });

  it('branch options for a tenant-wide reader merge the index and the profile, by name', async () => {
    getBranchIndex.mockResolvedValueOnce(
      new Map([
        [BRANCH_C, indexEntry('Mombasa')],
        [BRANCH_A, indexEntry('Westlands')],
      ]),
    );
    const options = await service.postedBranchOptions(
      { tenantWide: true, branchIds: [] },
      profileWith({
        selected: branch(BRANCH_A, 'Westlands'),
        assigned: [branch(BRANCH_B, 'Nakuru')],
      }),
    );
    expect(options).toEqual([
      { value: BRANCH_C, label: 'Mombasa' },
      { value: BRANCH_B, label: 'Nakuru' },
      { value: BRANCH_A, label: 'Westlands' },
    ]);
  });

  it('branch options for a scoped reader are its branchIds only, named, with the short-id fallback', async () => {
    getBranchIndex.mockResolvedValueOnce(
      new Map([
        [BRANCH_C, indexEntry('Mombasa')],
        [BRANCH_A, indexEntry('Westlands')],
      ]),
    );
    const options = await service.postedBranchOptions(
      { tenantWide: false, branchIds: [BRANCH_B, BRANCH_C, BRANCH_D] },
      profileWith({ selected: null, assigned: [branch(BRANCH_B, 'Nakuru')] }),
    );
    expect(options).toEqual([
      { value: BRANCH_D, label: 'Branch 0b100000' },
      { value: BRANCH_C, label: 'Mombasa' },
      { value: BRANCH_B, label: 'Nakuru' },
    ]);
  });

  it('resolveJournalNumbers reads at most 3 distinct ids and skips failures', async () => {
    apiGet.mockImplementation((path: string) => {
      if (path.endsWith(BRANCH_B)) return Promise.reject(new Error('gone'));
      return Promise.resolve({ entryNumber: path.slice(-4) });
    });
    const ids = [ID, BRANCH_B, null, ID, OTHER, BRANCH_C];
    const numbers = await service.resolveJournalNumbers(ids);
    expect(apiGet).toHaveBeenCalledTimes(3);
    expect(numbers.get(ID)).toBe(ID.slice(-4));
    expect(numbers.get(OTHER)).toBe(OTHER.slice(-4));
    expect(numbers.has(BRANCH_B)).toBe(false);
    expect(numbers.has(BRANCH_C)).toBe(false);
  });

  it('recognises the not-found and hidden codes', () => {
    expect(service.isPostedJournalNotFound('accounting.journal_not_found')).toBe(true);
    expect(service.isPostedJournalNotFound('resource_not_found')).toBe(true);
    expect(service.isPostedJournalNotFound('forbidden')).toBe(false);
    expect(service.isPostedJournalHidden('forbidden')).toBe(true);
    expect(service.isPostedJournalHidden('accounting.journal_not_found')).toBe(false);
  });
});
