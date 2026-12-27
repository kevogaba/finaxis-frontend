import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { knownAccounts, readCoverage } from './statement-service';

const { apiGet, listAccounts } = vi.hoisted(() => ({ apiGet: vi.fn(), listAccounts: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn(() => Promise.resolve(new Headers())) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('../accounts/settlement-account-service', () => ({ listAccounts }));

const account = { id: 'a1', name: 'Main', status: 'APPROVED', statementExpected: true };
const known = (truncated: boolean) =>
  ({ items: [account], truncated }) as unknown as Parameters<typeof readCoverage>[0];
const holder = {
  permissions: ['settlement_account.view'],
  tenantPermissions: ['settlement_account.view'],
  branchPermissions: {},
};

beforeEach(() => {
  apiGet.mockReset();
  listAccounts.mockReset();
});

describe('how far the statements go', () => {
  it('says so of each account, and that there are more accounts', async () => {
    apiGet.mockResolvedValue({
      items: [{ status: 'PARSED', from: '01-09-2026', to: '07-09-2026' }],
    });
    await expect(readCoverage(known(true), '2026-09-07')).resolves.toEqual({
      rows: [{ account, coverage: { upTo: '07-09-2026', coversToday: true } }],
      more: false,
      unseen: true,
    });
  });

  it('is unknown without the business date, never up to date or missing', async () => {
    const { rows } = await readCoverage(known(false), null);
    expect(rows).toEqual([{ account, coverage: null }]);
    expect(apiGet).not.toHaveBeenCalled();
  });
});

describe('the accounts a list names', () => {
  it('keep why they could not be read', async () => {
    listAccounts.mockRejectedValue(new BackendApiError(503, {}));
    const accounts = await knownAccounts(holder);
    expect(accounts.items).toEqual([]);
    expect(accounts.problem).not.toBeNull();
    expect(accounts.name('0a000000-0000-4000-8000-000000000001')).toMatch(/^Account /);
  });
});
