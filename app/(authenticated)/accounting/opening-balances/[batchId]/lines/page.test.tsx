import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import {
  BATCH_ID,
  CHECKER,
  MAKER,
  openingBatch,
  openingLine,
} from '@/modules/accounting/opening-balances/opening-fixtures';

const { getCurrentContextProfile, readAllOpeningLines, notFound } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  readAllOpeningLines: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound,
}));
vi.mock('@/modules/accounting/opening-balances/opening-service', () => ({
  readAllOpeningLines,
  isOpeningBatchNotFound: (code: string | null) => code === 'accounting.opening_batch_not_found',
}));
vi.mock('@/modules/accounting/opening-balances/opening-accounts', () => ({
  openingAccountOptions: () => Promise.resolve({ options: [], truncated: false }),
  openingBranchOptions: () => Promise.resolve([]),
}));
vi.mock('@/modules/accounting/opening-balances/opening-actions', () => ({
  replaceOpeningLinesAction: vi.fn(),
}));
vi.mock('@/lib/api/load', async () => {
  const { describeProblem } = await import('@/lib/api/problem');
  return {
    load: async <T,>(promise: Promise<T>) => {
      try {
        return { ok: true as const, value: await promise };
      } catch (error) {
        return { ok: false as const, problem: describeProblem(error) };
      }
    },
  };
});

const { default: EditOpeningLinesPage } = await import('./page');

const PREPARE = ['opening_balance.view', 'opening_balance.prepare', 'gl_account.view'];
function signIn(userId: string, codes = PREPARE) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: userId,
      permissions: codes,
      permission_scopes: permissionScopes(codes),
      selected_branch: null,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}
const show = async () => {
  renderWithProviders(
    await EditOpeningLinesPage({ params: Promise.resolve({ batchId: BATCH_ID }) }),
  );
};
const editor = () => screen.queryByRole('button', { name: 'Save lines' });

describe('edit opening lines page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn(MAKER);
    readAllOpeningLines.mockResolvedValue({
      complete: true,
      batch: openingBatch(),
      lines: [openingLine()],
    });
  });

  it('opens the editor on the whole set of one version', async () => {
    await show();
    expect(editor()).toBeInTheDocument();
  });

  it('never opens it on an incomplete read', async () => {
    readAllOpeningLines.mockResolvedValue({ complete: false });
    await show();
    expect(editor()).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Load the lines again' })).toBeInTheDocument();
  });

  it('never opens it when a page failed', async () => {
    readAllOpeningLines.mockRejectedValue(new BackendApiError(503));
    await show();
    expect(editor()).not.toBeInTheDocument();
    expect(screen.getByText(/Every line has to load before you can edit/)).toBeInTheDocument();
  });

  it('refuses someone else’s draft, and a batch that is not a draft', async () => {
    signIn(CHECKER);
    await show();
    expect(screen.getByText(/Only the person who created this draft/)).toBeInTheDocument();
    readAllOpeningLines.mockResolvedValue({
      complete: true,
      batch: openingBatch({ status: 'POSTED' }),
      lines: [],
    });
    await show();
    expect(screen.getByText(/Only a draft can be changed/)).toBeInTheDocument();
    expect(editor()).not.toBeInTheDocument();
  });

  it('reads nothing without the permission', async () => {
    signIn(MAKER, ['opening_balance.view']);
    await show();
    expect(readAllOpeningLines).not.toHaveBeenCalled();
  });

  it('is not found for an unknown batch', async () => {
    readAllOpeningLines.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.opening_batch_not_found' }),
    );
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
