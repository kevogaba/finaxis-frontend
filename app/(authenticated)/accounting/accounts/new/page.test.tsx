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
vi.mock('@/modules/accounting/chart/chart-actions', () => ({
  createAccountAction: vi.fn(),
  updateAccountAction: vi.fn(),
}));

const { default: NewAccountPage } = await import('./page');

const PARENT = '33333333-3333-4333-8333-333333333333';
const page = (parent?: string | string[]) =>
  NewAccountPage({
    searchParams: Promise.resolve(parent === undefined ? {} : { parent }),
  });

describe('NewAccountPage', () => {
  it('offers the create form to a holder of gl_account.create', async () => {
    auth.codes = ['gl_account.view', 'gl_account.create'];
    renderWithProviders(await page());

    expect(screen.getByRole('heading', { level: 1, name: 'New account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeInTheDocument();
  });

  it('shows the forbidden state without gl_account.create', async () => {
    auth.codes = ['gl_account.view'];
    renderWithProviders(await page());

    expect(screen.getByRole('heading', { level: 1, name: 'New account' })).toBeInTheDocument();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create draft' })).toBeNull();
  });

  it('prefills the parent from a valid parent query, for a child account', async () => {
    auth.codes = ['gl_account.view', 'gl_account.create'];
    renderWithProviders(await page(PARENT));

    expect(screen.getByRole('textbox', { name: 'Parent account ID' })).toHaveValue(PARENT);
  });

  it('ignores a parent query that is not a UUID', async () => {
    auth.codes = ['gl_account.view', 'gl_account.create'];
    renderWithProviders(await page('not-a-uuid'));

    expect(screen.getByRole('textbox', { name: 'Parent account ID' })).toHaveValue('');
  });
});
