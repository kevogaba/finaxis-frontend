import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const ID = '11111111-1111-4111-8111-111111111111';
const CODES = ['opening_balance.view', 'gl_account.view'];
const EMPTY_PAGE = { page: 0, size: 25, totalItems: 0, totalPages: 0 };
const readLedgerShareLines = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { user_id: ID, permissions: CODES, permission_scopes: permissionScopes(CODES) },
      context: { organization: { id: ID } },
    }),
}));
// `load` as a page sees it, without the request it reads the session from.
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => {
    try {
      return { ok: true, value: await read };
    } catch {
      return {
        ok: false,
        problem: { title: "This couldn't be loaded", description: 'Try again.', code: 'x' },
      };
    }
  },
}));
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  resolveBranchNames: () => Promise.resolve(new Map()),
}));
vi.mock('@/modules/accounting/opening-balances/opening-service', () => ({
  getOpeningBatch: () =>
    Promise.resolve({ id: ID, status: 'POSTED', functionalCurrencyCode: 'KES', createdBy: ID }),
}));
vi.mock('@/modules/members/data-requests/request-service', () => ({
  readMembers: () => Promise.resolve(new Map()),
}));
vi.mock('@/modules/shares/openings/opening-shares-service', () => ({
  getOpeningShareTotals: () => Promise.resolve([]),
  listOpeningShares: () => Promise.resolve({ items: [], page: EMPTY_PAGE }),
  readLedgerShareLines: () => readLedgerShareLines() as unknown,
}));

const { default: OpeningMemberSharesPage } = await import('./page');

const show = async () =>
  renderWithProviders(
    <>
      {await OpeningMemberSharesPage({
        params: Promise.resolve({ batchId: ID }),
        searchParams: Promise.resolve({}),
      })}
    </>,
  );
const branches = () => within(screen.getByRole('region', { name: 'Share capital by branch' }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OpeningMemberSharesPage', () => {
  it("never says that there is no share capital when the batch's own lines can't be read", async () => {
    readLedgerShareLines.mockRejectedValue(new Error('unavailable'));
    await show();
    expect(branches().getByText("This couldn't be loaded")).toBeInTheDocument();
    expect(screen.queryByText('No share capital in this batch')).toBeNull();
    // The members are another read, and stay.
    expect(screen.getByRole('region', { name: "Members' shares" })).toBeInTheDocument();
  });

  it('says so only for a reader who sees the lines', async () => {
    readLedgerShareLines.mockResolvedValue([]);
    const { unmount } = await show();
    expect(branches().getByText('No share capital in this batch')).toBeInTheDocument();
    unmount();
    readLedgerShareLines.mockResolvedValue(null);
    await show();
    expect(branches().queryByText('No share capital in this batch')).toBeNull();
  });
});
