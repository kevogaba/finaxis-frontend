import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { permissions: auth.codes, permission_scopes: permissionScopes(auth.codes) },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
}));
vi.mock('@/modules/accounting/fiscal/fiscal-actions', () => ({
  createFiscalYearAction: vi.fn(),
  addFiscalPeriodAction: vi.fn(),
}));

const { default: NewFiscalYearPage } = await import('./page');

describe('NewFiscalYearPage', () => {
  it('is forbidden without fiscal_period.open', async () => {
    auth.codes = ['fiscal_period.view'];
    renderWithProviders(await NewFiscalYearPage());

    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create fiscal year' })).toBeNull();
  });

  it('offers the create form to a holder of fiscal_period.open', async () => {
    auth.codes = ['fiscal_period.view', 'fiscal_period.open'];
    renderWithProviders(await NewFiscalYearPage());

    expect(screen.getByRole('heading', { level: 1, name: 'New fiscal year' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create fiscal year' })).toBeInTheDocument();
  });
});
