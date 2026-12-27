import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Till } from '../tills/till-contract';

const apiGet = vi.fn();
const getTill = vi.fn();
const listTills = vi.fn();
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
vi.mock('../tills/till-service', () => ({
  getTill: (...args: unknown[]) => getTill(...args) as unknown,
  listTills: (...args: unknown[]) => listTills(...args) as unknown,
}));
vi.mock('@/modules/administration/settings/settings-service', () => ({
  readMakerCheckerSwitch: (...args: unknown[]) => readMakerCheckerSwitch(...args) as unknown,
}));

const { destinationChoices, movingCash, readEnds, readTransferSwitch } =
  await import('./transfer-service');

const page = (items: object[], totalItems = items.length) => ({ items, page: { totalItems } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('transfer service', () => {
  it('reads each till once and leaves out one that cannot be read', async () => {
    getTill.mockImplementation((id: string) =>
      id === 'b' ? Promise.reject(new Error('no')) : Promise.resolve({ id }),
    );
    const ends = await readEnds([
      { fromTillId: 'a', toTillId: 'b' },
      { fromTillId: 'c', toTillId: 'a' },
    ]);
    expect([...ends.keys()]).toEqual(['a', 'c']);
    expect(getTill).toHaveBeenCalledTimes(3);
  });

  it('reads the switch only for who asked, while it waits', async () => {
    readMakerCheckerSwitch.mockResolvedValue('off');
    const holder = { permissions: [] };
    const read = (status: 'PENDING' | 'APPROVED', userId: string) =>
      readTransferSwitch({ status, requestedBy: 'me' }, userId, holder);
    await expect(read('PENDING', 'other')).resolves.toBe('on');
    await expect(read('APPROVED', 'me')).resolves.toBe('on');
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
    await expect(read('PENDING', 'me')).resolves.toBe('off');
  });

  it('puts the cash to receive before the cash to decide, and says when there is more', async () => {
    apiGet
      .mockResolvedValueOnce(page([{ id: 'approved' }]))
      .mockResolvedValueOnce(page([{ id: 'pending' }], 21));
    await expect(movingCash('till')).resolves.toEqual({
      items: [{ id: 'approved' }, { id: 'pending' }],
      more: true,
    });
    apiGet.mockResolvedValueOnce(page([])).mockRejectedValueOnce(new Error('down'));
    await expect(movingCash('till')).resolves.toBeNull();
  });

  it("offers the branch's own vault first, and only tills of the same currency", async () => {
    const till = (id: string, over: object = {}) => ({
      ...{ id, name: id, kind: 'TILL', branchId: 'hq', currencyCode: 'KES' },
      ...over,
    });
    listTills.mockResolvedValue(
      page([
        till('west-vault', { kind: 'VAULT', branchId: 'west' }),
        till('own'),
        till('other'),
        till('vault', { kind: 'VAULT' }),
        till('dollars', { currencyCode: 'USD' }),
      ]),
    );
    const choices = await destinationChoices(till('own') as unknown as Till, String);
    expect(choices?.options.map(({ value }) => value)).toEqual(['vault', 'other', 'west-vault']);
    expect(choices?.vaultId).toBe('vault');
  });
});
