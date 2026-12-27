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

const { default: PaymentsLayout } = await import('./layout');

function profile(permissions: string[], codes: string[], branchOnly: string[] = []) {
  return {
    kind: 'resolved',
    profile: { permissions, permission_scopes: permissionScopes(codes, branchOnly) },
    context: { module: { id: 'administration', name: 'Administration' } },
  };
}

async function show() {
  return renderWithProviders(<>{await PaymentsLayout({ children: <div>Payments page</div> })}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PaymentsLayout', () => {
  it('renders the workspace for a tenant-wide settlement_account.view', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile(['settlement_account.view'], ['settlement_account.view']),
    );
    await show();
    expect(screen.getByText('Payments page')).toBeInTheDocument();
  });

  it('has nothing for a settlement_account.view held at one branch: it is tenant-wide', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile([], ['settlement_account.view'], ['settlement_account.view']),
    );
    await show();
    expect(screen.getByText('No payments access')).toBeInTheDocument();
  });

  it('opens for a till.view held at one branch: the tills are read at their branch', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(profile([], ['till.view'], ['till.view']));
    await show();
    expect(screen.getByText('Payments page')).toBeInTheDocument();
  });

  it('says there is no access without the code, under one h1', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile(['membership.view'], ['membership.view']),
    );
    await show();
    expect(screen.getByText('No payments access')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Payments page')).toBeNull();
  });

  it('sends a platform context to its own workspace', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: { permissions: ['settlement_account.view'], permission_scopes: [] },
      context: { module: { id: 'platform-administration', name: 'Platform Administration' } },
    });
    await expect(show()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/platform-admin');
  });

  it('passes an unresolved context through to the authenticated layout', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({ kind: 'missing' });
    await show();
    expect(screen.getByText('Payments page')).toBeInTheDocument();
  });
});
