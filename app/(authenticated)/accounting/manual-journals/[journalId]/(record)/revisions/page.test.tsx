import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ManualJournalRevision } from '@/modules/accounting/journals/journal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const listManualJournalRevisions = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/journals/journal-service')>()),
  listManualJournalRevisions: (id: string, query: unknown) =>
    listManualJournalRevisions(id, query) as unknown,
  resolveBranchNames: () => Promise.resolve(new Map()),
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  getBranchIndex: () => Promise.resolve(new Map()),
  resolveUserNames: () => Promise.resolve(new Map()),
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

const { redirect, router } = vi.hoisted(() => {
  const push = vi.fn();
  return {
    redirect: vi.fn((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    }),
    router: { push, replace: vi.fn(), refresh: vi.fn() },
  };
});
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    redirect,
    notFound: () => {
      throw new Error('NEXT_NOT_FOUND');
    },
    usePathname: () => `/accounting/manual-journals/${JOURNAL_ID}/revisions`,
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(),
  };
});

const listGlAccounts = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (query: unknown) => listGlAccounts(query) as unknown,
  getGlAccount: () => Promise.reject(new Error('unused')),
}));

const { default: RevisionsPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const BASE = `/accounting/manual-journals/${JOURNAL_ID}/revisions`;

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes),
      selected_branch: null,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

function revision(number: number, amendedBy: string): ManualJournalRevision {
  return {
    revisionNumber: number,
    replacedRowVersion: number,
    title: `Draft ${number}`,
    narrative: '',
    externalReference: null,
    branchId: null,
    transactionDate: '07-09-2026',
    valueDate: null,
    postingDate: null,
    lines: [],
    amendedBy,
    amendedAt: '2026-09-08T07:15:00Z',
  };
}

function pageOf(items: ManualJournalRevision[], number: number, totalItems: number) {
  return {
    items,
    page: {
      number,
      size: 10,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / 10)),
      hasNext: false,
      hasPrevious: number > 0,
    },
  };
}

async function call(search = '') {
  return RevisionsPage({
    params: Promise.resolve({ journalId: JOURNAL_ID }),
    searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(search))),
  });
}

describe('manual journal revisions page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    listManualJournalRevisions.mockReset();
    redirect.mockClear();
    listGlAccounts.mockReset();
    resolved(['journal.view']);
  });

  it('redirects a page past the end to the last page', async () => {
    listManualJournalRevisions.mockResolvedValue(pageOf([], 5, 12));

    await expect(call('page=5&size=10')).rejects.toThrow(`NEXT_REDIRECT:${BASE}?page=1&size=10`);
    expect(listManualJournalRevisions).toHaveBeenCalledWith(JOURNAL_ID, { page: 5, size: 10 });
  });

  it('redirects a 422 history_page_invalid to the tab without a page', async () => {
    listManualJournalRevisions.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.history_page_invalid' }),
    );

    await expect(call('page=-3')).rejects.toThrow(`NEXT_REDIRECT:${BASE}`);
  });

  it('says the journal has not been edited when there are no revisions', async () => {
    listManualJournalRevisions.mockResolvedValue(pageOf([], 0, 0));
    renderWithProviders(<>{await call()}</>);

    expect(
      screen.getByText('This journal has not been edited since it was created.'),
    ).toBeInTheDocument();
  });

  it('names the caller as You in each revision summary', async () => {
    listManualJournalRevisions.mockResolvedValue(
      pageOf([revision(1, 'me-1'), revision(2, '0196c8a2-7d2f-7b1e-8a55-0000000000ff')], 0, 2),
    );
    renderWithProviders(<>{await call()}</>);

    expect(screen.getByText(/Revision 1 · .* · You$/)).toBeInTheDocument();
    expect(screen.getByText(/Revision 2 · .* · Another member \(0196c8a2\)$/)).toBeInTheDocument();
  });
});
