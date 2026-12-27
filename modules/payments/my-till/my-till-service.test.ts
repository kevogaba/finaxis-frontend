import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
const listTills = vi.fn();
const latestSessions = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => {
    try {
      return { ok: true, value: await read };
    } catch {
      return { ok: false, problem: { code: 'unavailable' } };
    }
  },
}));
vi.mock('../tills/till-service', () => ({
  listTills: (...args: unknown[]) => listTills(...args) as unknown,
  latestSessions: (...args: unknown[]) => latestSessions(...args) as unknown,
}));

const { freeTills, getTillSession, listMovements } = await import('./my-till-service');

const ID = '5f000000-0000-4000-8000-000000000101';
const CODES = ['till.view', 'till_session.operate'];
const tills = (...rows: [string, string][]) => ({
  items: rows.map(([id, branchId]) => ({ id, branchId, name: `Till ${id}` })),
  page: { totalItems: rows.length },
});

beforeEach(() => {
  vi.clearAllMocks();
  latestSessions.mockResolvedValue(new Map());
});

describe('my till service', () => {
  it('reads the newest movements first, and never sends a malformed id', async () => {
    await listMovements(ID, { page: 1, size: 20 });
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      `/api/v1/till-sessions/${ID}/movements?newest_first=true&page=1&size=20`,
    );
    await expect(listMovements('../x', { page: 0, size: 20 })).rejects.toThrow();
    await expect(getTillSession('../x')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('offers the tills nobody has open, where the person may hold one', async () => {
    listTills.mockResolvedValue(tills(['a', 'hq'], ['b', 'hq'], ['c', 'west'], ['d', 'hq']));
    latestSessions.mockResolvedValue(
      new Map([
        ['a', { status: 'OPEN' }],
        ['b', { status: 'CLOSED' }],
        ['d', undefined],
      ]),
    );
    const holder = {
      permissions: CODES,
      branchPermissions: Object.fromEntries(CODES.map((code) => [code, ['hq']])),
    };
    const free = await freeTills(holder, 'hq', (id) => id.toUpperCase());
    expect(free).toEqual({
      options: [
        { value: 'b', label: 'Till b · HQ' },
        { value: 'd', label: 'Till d · HQ' },
      ],
      truncated: false,
    });
    expect(listTills).toHaveBeenCalledWith(expect.objectContaining({ branchId: 'hq' }));
  });

  it('says when the tills cannot be read', async () => {
    listTills.mockRejectedValue(new Error('down'));
    await expect(freeTills({ permissions: [] }, null, String)).resolves.toBeNull();
  });
});
