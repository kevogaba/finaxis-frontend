import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const CHECKER = '22222222-2222-4222-8222-222222222222';
const MAKER = '33333333-3333-4333-8333-333333333333';
const CODES = ['share_product.view', 'share_product.propose', 'share_product.approve'];
const TERMS = {
  id: 'v-3',
  productId: PRODUCT,
  versionNumber: 3,
  status: 'PENDING',
  effectiveFrom: '2027-01-01',
  effectiveTo: null,
  currencyCode: 'KES',
  parValue: '120.00',
  minimumPaid: '20000.00',
  transferable: true,
  seizableOnDefault: false,
  mappingSetId: 'set-1',
  regulatorApprovalReference: null,
  proposedBy: MAKER,
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
};
const getCurrentTerms = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { user_id: CHECKER, permissions: CODES, permission_scopes: permissionScopes(CODES) },
      context: { organization: { id: PRODUCT } },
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
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  resolveUserNames: () => Promise.resolve(new Map()),
}));
vi.mock('@/modules/shares/products/share-product-service', () => ({
  getCurrentTerms: () => getCurrentTerms() as unknown,
  getShareProduct: () => Promise.resolve({ id: PRODUCT, name: 'Ordinary shares' }),
  getShareTerms: () => Promise.resolve(TERMS),
  mappingSetNames: () => Promise.resolve((id: string) => id),
  readTermsSwitch: () => Promise.resolve('on'),
}));

const { default: ShareTermsPage } = await import('./page');

const show = async () =>
  renderWithProviders(
    <>
      {await ShareTermsPage({
        params: Promise.resolve({ productId: PRODUCT, versionId: 'v-3' }),
      })}
    </>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ShareTermsPage', () => {
  it("offers no approval while the approved terms can't be read, and says why", async () => {
    getCurrentTerms.mockRejectedValue(new Error('unavailable'));
    await show();
    const changes = within(screen.getByRole('region', { name: 'What changes' }));
    expect(changes.getByText("This couldn't be loaded")).toBeInTheDocument();
    expect(screen.getByText(/can't be approved yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('offers approval of the first terms, which change nothing', async () => {
    getCurrentTerms.mockResolvedValue({ approved: null, pending: TERMS });
    await show();
    expect(screen.queryByRole('region', { name: 'What changes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });
});
