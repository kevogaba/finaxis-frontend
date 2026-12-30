import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const apiGet = vi.fn();
const approvedMappingSets = vi.fn();
const getGlAccount = vi.fn();
const readMakerCheckerSwitch = vi.fn();
const getBranchIndexResult = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/lookups', () => ({
  getBranchIndexResult: () => getBranchIndexResult() as unknown,
}));
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  getGlAccount: (id: string) => getGlAccount(id) as unknown,
}));
vi.mock('@/modules/accounting/mapping-sets/mapping-service', () => ({ getMappingSet: vi.fn() }));
vi.mock('@/modules/accounting/posting-rules/posting-rule-service', () => ({
  approvedMappingSets: () => approvedMappingSets() as unknown,
}));
vi.mock('@/modules/administration/settings/settings-service', () => ({
  readMakerCheckerSwitch: (...args: unknown[]) => readMakerCheckerSwitch(...args) as unknown,
}));

const {
  accountNames,
  branchChoices,
  getAccount,
  mappingSetChoices,
  readAccountSwitch,
  settingsLayoutChoices,
} = await import('./settlement-account-service');

const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const LEDGER = 'e4000000-0000-4000-8000-000000000004';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('settlement account service', () => {
  it('never sends a malformed id', async () => {
    await expect(getAccount('../members')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('offers the active branches only, and says when there are more', async () => {
    getBranchIndexResult.mockResolvedValue({
      entries: new Map([
        ['a', { name: 'Head Office', status: 'ACTIVE' }],
        ['b', { name: 'Old town', status: 'CLOSED' }],
      ]),
      capped: true,
    });
    await expect(branchChoices()).resolves.toEqual({
      options: [{ value: 'a', label: 'Head Office' }],
      truncated: true,
    });
  });

  it('reads the mapping sets only for who may view them', async () => {
    await expect(mappingSetChoices(holder())).resolves.toBeNull();
    expect(approvedMappingSets).not.toHaveBeenCalled();
    approvedMappingSets.mockResolvedValue({
      sets: [{ id: 's', name: 'Bank', code: 'BANK' }],
      truncated: false,
    });
    await expect(mappingSetChoices(holder('account_mapping.view'))).resolves.toEqual({
      options: [{ value: 's', label: 'Bank (BANK)' }],
      truncated: false,
    });
  });

  it('names what the reader may see, and shortens the id of what they may not', async () => {
    getGlAccount.mockResolvedValue({ code: '1010', name: 'Bank' });
    const account = {
      mappingSetId: '5f000000-0000-4000-8000-000000000011',
      glAccountId: LEDGER,
      statementLayoutId: null,
      payoutLayoutId: null,
    } as Parameters<typeof accountNames>[0];
    const names = await accountNames(account, holder('gl_account.view'));
    expect(names.ledgerAccount).toBe('1010 · Bank');
    expect(names.mappingSet).toMatch(/^Set /);
    expect(names.statementLayout).toBeNull();
  });

  it('keeps the layout in use a choice where the list leaves it out or is unread', async () => {
    const LISTED = '5f000000-0000-4000-8000-000000000021';
    const OLD = '5f000000-0000-4000-8000-000000000022';
    const page = { page: 0, size: 100, totalItems: 101, totalPages: 2 };
    const items = [{ id: LISTED, name: 'New', code: 'NEW' }];
    apiGet.mockImplementation((path: string) =>
      Promise.resolve(path.includes(OLD) ? { id: OLD, name: 'Old', code: 'OLD' } : { items, page }),
    );
    const read = await settingsLayoutChoices({ statementLayoutId: OLD, payoutLayoutId: LISTED });
    expect(read.statements?.options.map(({ label }) => label)).toEqual(['Old (OLD)', 'New (NEW)']);
    expect(read.payouts?.options).toHaveLength(1);

    apiGet.mockRejectedValue(new BackendApiError(503, {}));
    const unread = await settingsLayoutChoices({ statementLayoutId: OLD, payoutLayoutId: null });
    expect(unread.statements).toMatchObject({ options: [{ value: OLD }], unread: true });
    expect(unread.payouts).toBeNull();
  });

  it('reads the second-person setting for the proposer of one that waits alone', async () => {
    readMakerCheckerSwitch.mockResolvedValue('off');
    const waiting = { status: 'PENDING', proposedBy: 'me' } as const;
    await expect(readAccountSwitch(waiting, 'other', holder())).resolves.toBe('on');
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
    await expect(readAccountSwitch(waiting, 'me', holder())).resolves.toBe('off');
  });
});
