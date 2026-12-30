import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Till, TillSession } from './till-contract';

const apiGet = vi.fn();
const getBranchIndexResult = vi.fn();
const getBusinessDate = vi.fn();
const readMakerCheckerSwitch = vi.fn();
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
vi.mock('@/lib/api/lookups', () => ({
  getBranchIndexResult: () => getBranchIndexResult() as unknown,
}));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));
vi.mock('@/modules/administration/settings/settings-service', () => ({
  readMakerCheckerSwitch: (...args: unknown[]) => readMakerCheckerSwitch(...args) as unknown,
}));

const {
  getTill,
  latestSession,
  latestSessions,
  openBusinessDate,
  readDifferenceSwitch,
  tillBranchChoices,
} = await import('./till-service');

const ID = '5f000000-0000-4000-8000-000000000001';
const OTHER = '5f000000-0000-4000-8000-000000000002';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('till service', () => {
  it('never sends a malformed id', async () => {
    await expect(getTill('../members')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('tells a till nobody opened from one whose days cannot be read', async () => {
    apiGet.mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error('down'));
    const read = await latestSessions([{ id: ID }, { id: OTHER }] as Till[]);
    expect(read.get(ID)).toBeNull();
    expect(read.get(OTHER)).toBeUndefined();
    expect(apiGet.mock.calls[0]?.[0]).toBe(`/api/v1/tills/${ID}/sessions?page=0&size=1`);
    apiGet.mockResolvedValueOnce({ items: [{ id: 'day' }] });
    await expect(latestSession(ID)).resolves.toEqual({ id: 'day' });
  });

  it('offers the active branches where this person manages tills', async () => {
    getBranchIndexResult.mockResolvedValue({
      entries: new Map([
        ['a', { name: 'Head Office', status: 'ACTIVE' }],
        ['b', { name: 'Old town', status: 'CLOSED' }],
        ['c', { name: 'Westlands', status: 'ACTIVE' }],
      ]),
      capped: false,
    });
    const codes = ['till.manage', 'till.view'];
    const everywhere = await tillBranchChoices({ permissions: codes, tenantPermissions: codes });
    expect(everywhere.options.map(({ value }) => value)).toEqual(['a', 'c']);
    const atOne = await tillBranchChoices({
      permissions: codes,
      branchPermissions: { 'till.manage': ['c'], 'till.view': ['a', 'c'] },
    });
    expect(atOne.options).toEqual([{ value: 'c', label: 'Westlands' }]);
  });

  it('gives the business date only while the day is open', async () => {
    getBusinessDate.mockResolvedValueOnce({ status: 'OPEN', date: '2026-09-07' });
    await expect(openBusinessDate()).resolves.toBe('2026-09-07');
    getBusinessDate.mockResolvedValueOnce({ status: 'CLOSED', date: '2026-09-07' });
    await expect(openBusinessDate()).resolves.toBeNull();
    getBusinessDate.mockRejectedValueOnce(new Error('forbidden'));
    await expect(openBusinessDate()).resolves.toBeUndefined();
  });

  it('reads the setting for the holder of a waiting difference alone', async () => {
    const holder = { permissions: [] };
    const session = { differenceStatus: 'PENDING', tellerId: 'me' } as TillSession;
    await expect(readDifferenceSwitch(session, 'other', holder)).resolves.toBe('on');
    await expect(readDifferenceSwitch(null, 'me', holder)).resolves.toBe('on');
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
    readMakerCheckerSwitch.mockResolvedValue('off');
    await expect(readDifferenceSwitch(session, 'me', holder)).resolves.toBe('off');
    expect(readMakerCheckerSwitch).toHaveBeenCalledWith('till_variances', holder);
  });
});
