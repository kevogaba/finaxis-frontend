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

const { default: LoansLayout } = await import('./layout');

function profile(permissions: string[], codes: string[], branchOnly: string[] = []) {
  return {
    kind: 'resolved',
    profile: { permissions, permission_scopes: permissionScopes(codes, branchOnly) },
    context: { module: { id: 'administration', name: 'Administration' } },
  };
}

async function show() {
  return renderWithProviders(<>{await LoansLayout({ children: <div>Loans page</div> })}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('LoansLayout', () => {
  it('renders the workspace for a tenant-wide loan_product.view', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile(['loan_product.view'], ['loan_product.view']),
    );
    await show();
    expect(screen.getByText('Loans page')).toBeInTheDocument();
  });

  it('opens for a loan.view held at one branch: a loan is read where it is', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(profile([], ['loan.view'], ['loan.view']));
    await show();
    expect(screen.getByText('Loans page')).toBeInTheDocument();
  });

  it('has nothing for a loan_product.view held at one branch: products are tenant-wide', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile([], ['loan_product.view'], ['loan_product.view']),
    );
    await show();
    expect(screen.getByText('No loans access')).toBeInTheDocument();
  });

  it('says there is no access without the code, under one h1', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile(['membership.view'], ['membership.view']),
    );
    await show();
    expect(screen.getByText('No loans access')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Loans page')).toBeNull();
  });

  it('sends a platform context to its own workspace', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: { permissions: ['loan_product.view'], permission_scopes: [] },
      context: { module: { id: 'platform-administration', name: 'Platform Administration' } },
    });
    await expect(show()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/platform-admin');
  });

  it('passes an unresolved context through to the authenticated layout', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({ kind: 'missing' });
    await show();
    expect(screen.getByText('Loans page')).toBeInTheDocument();
  });
});
