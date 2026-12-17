import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getPostedJournalByNumber = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  getPostedJournalByNumber: (number: string) => getPostedJournalByNumber(number) as unknown,
  isPostedJournalNotFound: (code: string | null) =>
    code === 'accounting.journal_not_found' || code === 'resource_not_found',
  isPostedJournalHidden: (code: string | null) => code === 'forbidden',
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

const { redirect } = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return { ...actual, redirect };
});

const { default: FindJournalPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b99';

function resolved(codes: string[], branchOnly: string[] = []) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, branchOnly),
      selected_branch: null,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function show(number?: string) {
  const searchParams = number === undefined ? {} : { number };
  renderWithProviders(await FindJournalPage({ searchParams: Promise.resolve(searchParams) }));
}

describe('find a journal page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getPostedJournalByNumber.mockReset();
    redirect.mockClear();
    resolved(['journal.view']);
  });

  it('shows the heading and the number field with no request when no number is given', async () => {
    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Find a journal' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Entry number' })).toHaveValue('');
    expect(getPostedJournalByNumber).not.toHaveBeenCalled();
  });

  it('shows the hint for a malformed number, with no request', async () => {
    await show('12a');

    expect(screen.getByText('Enter an entry number: digits only, like 1001.')).toBeInTheDocument();
    expect(getPostedJournalByNumber).not.toHaveBeenCalled();
  });

  it('shows the hint for an empty number, with no request', async () => {
    await show('');

    expect(screen.getByText('Enter an entry number: digits only, like 1001.')).toBeInTheDocument();
    expect(getPostedJournalByNumber).not.toHaveBeenCalled();
  });

  it('redirects to the record of the journal with that number', async () => {
    getPostedJournalByNumber.mockResolvedValue({ id: JOURNAL_ID });

    await expect(show('1001')).rejects.toThrow(`REDIRECT:/accounting/journals/${JOURNAL_ID}`);
    expect(getPostedJournalByNumber).toHaveBeenCalledWith('1001');
  });

  it('says no journal has the number on 404', async () => {
    getPostedJournalByNumber.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.journal_not_found' }),
    );
    await show('9999');

    expect(screen.getByText('No journal has the number 9999.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Entry number' })).toHaveValue('9999');
  });

  it('says the journal is not on a branch you can see on 403', async () => {
    getPostedJournalByNumber.mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    await show('1001');

    expect(
      screen.getByText('No journal numbered 1001 is on a branch you can see.'),
    ).toBeInTheDocument();
  });

  it('shows the forbidden state without journal.view anywhere', async () => {
    resolved(['gl_account.view']);
    await show('1001');

    expect(
      screen.getByText('Posted journals need the journal view permission.'),
    ).toBeInTheDocument();
    expect(getPostedJournalByNumber).not.toHaveBeenCalled();
  });
});
