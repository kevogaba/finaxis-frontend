import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import {
  appropriation,
  APPROPRIATION_ID,
  CHECKER,
  MAKER,
  REQUEST_ID,
  THIRD,
} from '@/modules/accounting/appropriations/appropriation-fixtures';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

vi.mock('server-only', () => ({}));
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  notFound: () => notFound(),
}));
const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
const getAppropriation = vi.fn();
const findAppropriationJournal = vi.fn();
vi.mock('@/modules/accounting/appropriations/appropriation-service', () => ({
  getAppropriation: (id: string) => getAppropriation(id) as unknown,
  findAppropriationJournal: (value: unknown) => findAppropriationJournal(value) as unknown,
  isAppropriationNotFound: (code: string) => code === 'accounting.appropriation_not_found',
}));
vi.mock('@/modules/accounting/appropriations/appropriation-actions', () => ({
  appropriationTransitionAction: vi.fn(),
}));
vi.mock('@/modules/accounting/journals/account-options', () => ({
  journalLineAccountNames: () => Promise.resolve({ accounts: {}, index: null }),
}));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => Promise.resolve({ date: '07-09-2026' }),
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('UTC'),
  resolveUserNames: () => Promise.resolve(new Map([[MAKER, 'Ama Accountant']])),
}));
// The real `load()` needs the request scope; this keeps its contract.
vi.mock('@/lib/api/load', async () => {
  const { describeProblem } = await import('@/lib/api/problem');
  return {
    load: async <T,>(promise: Promise<T>) => {
      try {
        return { ok: true, value: await promise };
      } catch (error) {
        return { ok: false, problem: describeProblem(error) };
      }
    },
  };
});

const { default: AppropriationPage } = await import('./page');

const READS = ['appropriation.view', 'journal.view'];
const PREPARER = [...READS, 'appropriation.prepare', 'gl_account.view'];
async function show(codes: readonly string[] = READS, userId = THIRD, id = APPROPRIATION_ID) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: userId, permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { organization: { id: 'org-1' } },
  });
  return renderWithProviders(
    <>{await AppropriationPage({ params: Promise.resolve({ appropriationId: id }) })}</>,
  );
}

describe('surplus appropriation page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findAppropriationJournal.mockResolvedValue(null);
  });

  it('shows a rejected draft with its reason, and no journal', async () => {
    getAppropriation.mockResolvedValue(
      appropriation({ decidedBy: CHECKER, statusReason: 'Check the welfare amount' }),
    );
    await show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Surplus for the year to 31 Dec 2025',
    );
    expect(screen.getByRole('note')).toHaveTextContent('Check the welfare amount');
    expect(screen.queryByText('Posted journal')).not.toBeInTheDocument();
  });

  it('offers its maker one small form for each part of a draft, and nobody else', async () => {
    getAppropriation.mockResolvedValue(appropriation());
    const { unmount } = await show(PREPARER, MAKER);
    const edit = (name: string) => screen.queryByRole('link', { name });
    expect(edit('Edit year and surplus')).toHaveAttribute(
      'href',
      `/accounting/appropriations/${APPROPRIATION_ID}/edit/year`,
    );
    expect(edit('Edit transfers')).toHaveAttribute(
      'href',
      `/accounting/appropriations/${APPROPRIATION_ID}/edit/lines`,
    );
    unmount();
    await show(PREPARER, THIRD);
    expect(edit('Edit transfers')).not.toBeInTheDocument();
  });

  it.each([
    ['POSTED', 'Approval note: As agreed'],
    ['CANCELLED', 'Cancelled with this reason: As agreed'],
    ['REVERSED', 'Reversed with this reason: As agreed'],
  ])('leads the reason of a %s one with what it was', async (status, sentence) => {
    getAppropriation.mockResolvedValue(appropriation({ status, statusReason: 'As agreed' }));
    await show();
    expect(screen.getByRole('note')).toHaveTextContent(sentence);
  });

  it('links to the journal it posted, or says it was not found', async () => {
    const posted = appropriation({ status: 'POSTED', postingRequestId: REQUEST_ID });
    getAppropriation.mockResolvedValue(posted);
    findAppropriationJournal.mockResolvedValueOnce({ id: 'j-1', entryNumber: '1050' });
    const { unmount } = await show();
    expect(screen.getByRole('link', { name: 'Journal 1050' })).toHaveAttribute(
      'href',
      '/accounting/journals/j-1',
    );
    unmount();
    await show();
    expect(screen.getByText("The journal couldn't be found from here.")).toBeVisible();
  });

  it('does not look for the journal without the journals view', async () => {
    getAppropriation.mockResolvedValue(
      appropriation({ status: 'POSTED', postingRequestId: REQUEST_ID }),
    );
    await show(['appropriation.view']);
    expect(findAppropriationJournal).not.toHaveBeenCalled();
    expect(screen.queryByText('Posted journal')).not.toBeInTheDocument();
  });

  it('refuses a reader without the view, and never reads it', async () => {
    await show(['journal.view']);
    expect(getAppropriation).not.toHaveBeenCalled();
    expect(screen.getByText(/need access across the organisation/)).toBeVisible();
  });

  it('answers an unknown or malformed id with not found', async () => {
    getAppropriation.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.appropriation_not_found' }),
    );
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(show(READS, THIRD, 'nope')).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
