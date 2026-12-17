import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const getCurrentContextProfile = vi.fn();
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const { default: AccountingLayout } = await import('./layout');

function tenantProfile(codes: string[], branchOnly: string[] = []) {
  return {
    kind: 'resolved',
    profile: { permissions: codes, permission_scopes: permissionScopes(codes, branchOnly) },
    context: { module: { id: 'administration', name: 'Administration' } },
  };
}

async function show(children = <div>Accounting page</div>) {
  return renderWithProviders(<>{await AccountingLayout({ children })}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AccountingLayout', () => {
  it('renders the workspace for a holder of a tenant-wide accounting read', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(tenantProfile(['journal.view']));
    await show();
    expect(screen.getByText('Accounting page')).toBeInTheDocument();
  });

  it('renders the workspace for a branch-only journal.view holder (Review Focus 1)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      tenantProfile(['journal.view'], ['journal.view']),
    );
    await show();
    expect(screen.getByText('Accounting page')).toBeInTheDocument();
    expect(screen.queryByText('No accounting access')).toBeNull();
  });

  it('shows an inline forbidden state, not the children, with no accounting access (Review Focus 2)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(tenantProfile(['user.view']));
    await show();
    expect(screen.getByText('No accounting access')).toBeInTheDocument();
    expect(screen.queryByText('Accounting page')).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('gives the forbidden state exactly one h1 (AGENTS.md: one h1 per page)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(tenantProfile(['user.view']));
    await show();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps the workspace away from a branch-only chart reader at All branches', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: {
        permissions: [],
        permission_scopes: permissionScopes(['gl_account.view'], ['gl_account.view']),
      },
      context: { module: { id: 'administration', name: 'Administration' } },
    });
    await show();
    expect(screen.getByText('No accounting access')).toBeInTheDocument();
  });

  it('renders the workspace for a branch-only journal reader at All branches (Review Focus 1)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: {
        permissions: [],
        permission_scopes: permissionScopes(['journal.view'], ['journal.view']),
      },
      context: { module: { id: 'administration', name: 'Administration' } },
    });
    await show();
    expect(screen.getByText('Accounting page')).toBeInTheDocument();
  });

  it('sends platform contexts to the platform workspace (Review Focus 3)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      context: { module: { id: 'platform-administration', name: 'Platform Administration' } },
    });
    await expect(AccountingLayout({ children: <div /> })).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/platform-admin');
  });

  it('passes through while the context is unresolved, leaving that to the authenticated layout', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'redirect-to-context-selection',
      reason: 'invalid-context',
    });
    await show();
    expect(screen.getByText('Accounting page')).toBeInTheDocument();
    expect(screen.queryByText('No accounting access')).toBeNull();
  });
});
