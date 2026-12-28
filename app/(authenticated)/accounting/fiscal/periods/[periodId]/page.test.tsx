import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type {
  CloseEvidence,
  CloseRequest,
  FiscalPeriod,
  FiscalYear,
} from '@/modules/accounting/fiscal/fiscal-contract';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';

const { router } = vi.hoisted(() => {
  const push = vi.fn();
  return { router: { push, replace: vi.fn(), refresh: vi.fn() } };
});
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/accounting/fiscal',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

const auth = vi.hoisted(() => ({ codes: [] as string[], userId: 'me-1' }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: {
        user_id: auth.userId,
        permissions: auth.codes,
        permission_scopes: permissionScopes(auth.codes),
      },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  resolveUserNames: () => Promise.resolve(new Map()),
}));

const reads = vi.hoisted(
  (): {
    period: unknown;
    year: unknown;
    evidence: CloseEvidence | null;
    pending: CloseRequest | null;
    history: unknown;
    switchState: SwitchState;
  } => ({
    period: null,
    year: null,
    evidence: null,
    pending: null,
    history: null,
    switchState: 'off',
  }),
);

const switchRead = vi.hoisted(() => vi.fn());
const readinessRead = vi.hoisted(() => vi.fn());
vi.mock('@/modules/accounting/fiscal/fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/fiscal/fiscal-service')>()),
  getFiscalPeriod: () => reads.period,
  getFiscalYear: () => Promise.resolve(reads.year),
  getCloseEvidence: () => Promise.resolve(reads.evidence),
  getPendingCloseRequest: () => Promise.resolve(reads.pending),
  listCloseRequests: () => Promise.resolve(reads.history),
  getCloseReadiness: (id: string, early: boolean) => readinessRead(id, early) as Promise<string[]>,
  readPeriodCloseSwitch: (holder: unknown) =>
    switchRead(holder) as Promise<'on' | 'off' | 'unknown'>,
}));
vi.mock('@/modules/accounting/fiscal/fiscal-actions', () => ({
  periodTransitionAction: vi.fn(),
  closeRequestDecisionAction: vi.fn(),
}));

const { default: PeriodPage } = await import('./page');

const PERIOD_ID = '22222222-2222-4222-8222-222222222222';
const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const PERIOD: FiscalPeriod = {
  id: PERIOD_ID,
  fiscalYearId: YEAR_ID,
  number: 3,
  name: 'March 2026',
  startDate: '01-03-2026',
  endDate: '31-03-2026',
  status: 'OPEN',
  closedBy: null,
};
const YEAR: FiscalYear = {
  id: YEAR_ID,
  code: 'FY26',
  name: 'Financial year 2026',
  startDate: '01-01-2026',
  endDate: '31-12-2026',
  status: {
    periodCount: 12,
    coveredDays: 365,
    yearDays: 365,
    fullyDivided: true,
    closed: false,
    locked: false,
    periodsByStatus: { FUTURE: 0, OPEN: 1, CLOSED: 0, LOCKED: 0 },
  },
};
const PENDING: CloseRequest = {
  id: '33333333-3333-4333-8333-333333333333',
  fiscalPeriodId: PERIOD_ID,
  status: 'PENDING',
  closeBeforePeriodEnd: false,
  requestReason: 'Month end close',
  requestedBy: 'someone-else',
  requestedAt: '2026-03-31T10:28:00+03:00',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  rowVersion: 1,
};
const HISTORY_PAGE = {
  number: 0,
  size: 10,
  totalItems: 1,
  totalPages: 1,
  hasNext: false,
  hasPrevious: false,
};

const render = async (query: Record<string, string> = {}) =>
  renderWithProviders(
    await PeriodPage({
      params: Promise.resolve({ periodId: PERIOD_ID }),
      searchParams: Promise.resolve(query),
    }),
  );

describe('FiscalPeriodRecordPage', () => {
  beforeEach(() => {
    switchRead.mockReset();
    switchRead.mockResolvedValue('on');
    readinessRead.mockReset();
    readinessRead.mockResolvedValue([]);
    auth.userId = 'me-1';
    reads.period = Promise.resolve(PERIOD);
    reads.year = YEAR;
    reads.evidence = null;
    reads.pending = PENDING;
    reads.history = { items: [PENDING], page: HISTORY_PAGE };
  });

  it('renders the pending card, the evidence and the history', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.close'];
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'March 2026' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pending close request' })).toBeInTheDocument();
    expect(screen.getByText('This period has never been closed.')).toBeInTheDocument();
    const history = screen.getByRole('table', { name: 'Close requests' });
    expect(within(history).getByText('Month end close')).toBeInTheDocument();
    // A request is already waiting, so another can't be made.
    expect(screen.queryByRole('button', { name: 'Request close' })).toBeNull();
    expect(
      screen.getByText(
        "Your organisation closes periods by request and a second person's approval.",
      ),
    ).toBeInTheDocument();
  });

  it('reads no switch when the holder may not close', async () => {
    auth.codes = ['fiscal_period.view'];
    reads.pending = null;
    reads.history = { items: [], page: { ...HISTORY_PAGE, totalItems: 0, totalPages: 0 } };
    await render();

    expect(switchRead).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Close period' })).toBeNull();
  });

  it('reads what would refuse the close only for someone who may close, as the request asked', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.close'];
    reads.pending = { ...PENDING, closeBeforePeriodEnd: true };
    const { unmount } = await render();
    expect(readinessRead).toHaveBeenCalledWith(PERIOD_ID, true);
    unmount();

    readinessRead.mockReset();
    auth.codes = ['fiscal_period.view'];
    await render();
    expect(readinessRead).not.toHaveBeenCalled();
  });

  it('still offers the close when that read fails, and says it was not checked', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.close'];
    reads.pending = null;
    readinessRead.mockRejectedValue(
      new BackendApiError(409, { code: 'accounting.fiscal_period_transition_not_allowed' }),
    );
    await render();
    await userEvent.click(screen.getByRole('button', { name: 'Request close' }));
    expect(
      within(screen.getByRole('dialog')).getByText(/couldn't be checked just now/),
    ).toBeInTheDocument();
  });

  it('shows the forbidden state without fiscal_period.view', async () => {
    auth.codes = [];
    await render();

    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByText('March 2026')).toBeNull();
  });

  it('is not found for a missing period', async () => {
    auth.codes = ['fiscal_period.view'];
    reads.period = Promise.reject(
      new BackendApiError(404, { code: 'accounting.fiscal_period_not_found' }),
    );

    await expect(render()).rejects.toThrow();
  });

  it('links the period to its reports when the holder reads reports', async () => {
    auth.codes = ['fiscal_period.view', 'accounting_report.view'];
    await render();

    await userEvent.click(screen.getByRole('button', { name: 'More actions for March 2026' }));
    expect(screen.getByRole('menuitem', { name: 'Trial balance' })).toHaveAttribute(
      'href',
      `/accounting/reports/trial-balance?fiscal_period_id=${PERIOD_ID}`,
    );
    expect(screen.getByRole('menuitem', { name: 'Income statement' })).toHaveAttribute(
      'href',
      `/accounting/reports/income-statement?fiscal_period_id=${PERIOD_ID}`,
    );
    expect(screen.getByRole('menuitem', { name: 'Cash flow statement' })).toHaveAttribute(
      'href',
      `/accounting/reports/cash-flow?fiscal_period_id=${PERIOD_ID}`,
    );
    expect(screen.getByRole('menuitem', { name: 'Changes in equity' })).toHaveAttribute(
      'href',
      `/accounting/reports/changes-in-equity?fiscal_period_id=${PERIOD_ID}`,
    );
  });

  it('says that the last period closes the year, with a link to the preview', async () => {
    auth.codes = ['fiscal_period.view'];
    reads.period = Promise.resolve({ ...PERIOD, endDate: '31-12-2026' });
    await render();

    expect(screen.getByText(/last period of Financial year 2026/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See what the year-end close will post' }),
    ).toHaveAttribute('href', `/accounting/fiscal/${YEAR_ID}`);
  });

  it('shows no report links without the report view', async () => {
    auth.codes = ['fiscal_period.view'];
    await render();

    expect(screen.queryByRole('button', { name: /^More actions/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Trial balance' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Income statement' })).toBeNull();
  });
});
