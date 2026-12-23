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
} from '@/modules/accounting/opening-balances/opening-fixtures';

const { getCurrentContextProfile, readOpeningBatch, notFound } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  readOpeningBatch: vi.fn(),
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
  readOpeningBatch,
  isOpeningBatchNotFound: (code: string | null) => code === 'accounting.opening_batch_not_found',
}));
vi.mock('@/modules/accounting/opening-balances/opening-actions', () => ({
  importOpeningLinesAction: vi.fn(),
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

const { default: ImportOpeningLinesPage } = await import('./page');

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
    await ImportOpeningLinesPage({ params: Promise.resolve({ batchId: BATCH_ID }) }),
  );
};
const importer = () => screen.queryByRole('button', { name: 'Import and replace lines' });

describe('import opening lines page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn(MAKER);
    readOpeningBatch.mockResolvedValue(openingBatch({ lineCount: 3 }));
  });

  it('offers the import to the maker, with the lines it would replace', async () => {
    await show();
    expect(importer()).toBeInTheDocument();
    expect(screen.getByText(/This draft has 3 lines/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Columns of the file' })).toBeInTheDocument();
  });

  it('refuses someone else’s draft', async () => {
    signIn(CHECKER);
    await show();
    expect(screen.getByText(/Only the person who created this draft/)).toBeInTheDocument();
    expect(importer()).not.toBeInTheDocument();
  });

  it('refuses a batch that is not a draft', async () => {
    readOpeningBatch.mockResolvedValue(openingBatch({ status: 'POSTED' }));
    await show();
    expect(screen.getByText(/Only a draft can be changed/)).toBeInTheDocument();
    expect(importer()).not.toBeInTheDocument();
  });

  it('offers nothing when the batch could not be read', async () => {
    readOpeningBatch.mockRejectedValue(new BackendApiError(503));
    await show();
    expect(importer()).not.toBeInTheDocument();
  });

  it('reads nothing without the permission', async () => {
    signIn(MAKER, ['opening_balance.view']);
    await show();
    expect(readOpeningBatch).not.toHaveBeenCalled();
  });

  it('is not found for an unknown batch', async () => {
    readOpeningBatch.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.opening_batch_not_found' }),
    );
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
