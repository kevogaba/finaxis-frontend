import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accountFixture } from '../accounts/deposit-account-fixtures';

const listDepositAccounts = vi.fn();
vi.mock('@/lib/api/load', () => ({ load: vi.fn() }));
vi.mock('@/modules/administration/regulatory-profile/profile-service', () => ({
  getRegulatoryProfile: vi.fn(),
}));
vi.mock('@/modules/members/data-requests/request-service', () => ({ readMembers: vi.fn() }));
vi.mock('../accounts/deposit-account-service', () => ({
  listDepositAccounts: (...args: unknown[]) => listDepositAccounts(...args) as unknown,
}));

const { memberDestinations } = await import('./transfer-service');

const codes = ['savings.view', 'savings.transfer', 'bosa_deposit.view'];
const holder = { permissions: codes, tenantPermissions: codes };
const from = accountFixture();
const other = accountFixture({ id: '60100000-0000-4000-8000-000000000009' });
const pageOf = (items: unknown[], totalItems = items.length) =>
  Promise.resolve({ items, page: { totalItems } });

beforeEach(() => {
  vi.clearAllMocks();
  listDepositAccounts.mockImplementation((family: string) =>
    pageOf(family === 'savings' ? [from, other] : []),
  );
});

describe('memberDestinations', () => {
  it('offers the member’s other accounts, and says when some are missing', async () => {
    const all = await memberDestinations(from, holder);
    expect(all.destinations.map(({ id }) => id)).toEqual([other.id]);
    expect(all.more).toBe(false);
    listDepositAccounts.mockReturnValue(pageOf([from], 101));
    expect((await memberDestinations(from, holder)).more).toBe(true);
  });

  it('never takes a read that failed for having no other account', async () => {
    listDepositAccounts.mockRejectedValue(new Error('down'));
    await expect(memberDestinations(from, holder)).rejects.toThrow('down');
  });
});
