import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { FiscalYear } from '@/modules/accounting/fiscal/fiscal-contract';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { permissions: auth.codes, permission_scopes: permissionScopes(auth.codes) },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
}));

const reads = vi.hoisted((): { year: FiscalYear | null; periods: unknown } => ({
  year: null,
  periods: null,
}));
vi.mock('@/modules/accounting/fiscal/fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/fiscal/fiscal-service')>()),
  getFiscalYear: () => Promise.resolve(reads.year),
  listFiscalPeriods: () => Promise.resolve(reads.periods),
}));
vi.mock('@/modules/accounting/fiscal/fiscal-actions', () => ({
  addFiscalPeriodAction: vi.fn(),
}));

const { default: AddPeriodPage } = await import('./page');

const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const YEAR_BASE = {
  id: YEAR_ID,
  code: 'FY26',
  name: 'Financial year 2026',
  startDate: '01-01-2026',
  endDate: '31-12-2026',
};
const STATUS = {
  periodCount: 3,
  coveredDays: 90,
  yearDays: 365,
  fullyDivided: false,
  closed: false,
  locked: false,
  periodsByStatus: { FUTURE: 3, OPEN: 0, CLOSED: 0, LOCKED: 0 },
};

const render = async () =>
  renderWithProviders(await AddPeriodPage({ params: Promise.resolve({ yearId: YEAR_ID }) }));

describe('AddPeriodPage', () => {
  it('shows the fully-divided reason instead of the form', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.open'];
    reads.year = { ...YEAR_BASE, status: { ...STATUS, fullyDivided: true } };
    reads.periods = {
      items: [],
      page: {
        number: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      },
    };
    await render();

    expect(screen.getByText('This year is already divided into periods.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add period' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Financial year 2026' })).toHaveAttribute(
      'href',
      `/accounting/fiscal/${YEAR_ID}`,
    );
  });

  it('pre-fills the next start from the last period', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.open'];
    reads.year = { ...YEAR_BASE, status: STATUS };
    reads.periods = {
      items: [
        {
          id: 'p1',
          fiscalYearId: YEAR_ID,
          number: 3,
          name: 'Q1',
          startDate: '01-01-2026',
          endDate: '31-03-2026',
          status: 'CLOSED',
        },
      ],
      page: {
        number: 0,
        size: 20,
        totalItems: 1,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      },
    };
    await render();

    expect(screen.getByLabelText(/^Starts/)).toHaveValue('2026-04-01');
  });
});
