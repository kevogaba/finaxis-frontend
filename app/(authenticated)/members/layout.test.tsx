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

const { default: MembersLayout } = await import('./layout');

function profile(permissions: string[], codes: string[], branchOnly: string[] = []) {
  return {
    kind: 'resolved',
    profile: { permissions, permission_scopes: permissionScopes(codes, branchOnly) },
    context: { module: { id: 'administration', name: 'Administration' } },
  };
}

async function show() {
  return renderWithProviders(<>{await MembersLayout({ children: <div>Members page</div> })}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('MembersLayout', () => {
  it('renders the workspace for a tenant-wide member.view', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(profile(['member.view'], ['member.view']));
    await show();
    expect(screen.getByText('Members page')).toBeInTheDocument();
  });

  it('renders it for a member.view held at one branch, at All branches (BG-03)', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(profile([], ['member.view'], ['member.view']));
    await show();
    expect(screen.getByText('Members page')).toBeInTheDocument();
  });

  it('says there is no access without the code, under one h1', async () => {
    getCurrentContextProfile.mockResolvedValueOnce(
      profile(['membership.view'], ['membership.view']),
    );
    await show();
    expect(screen.getByText('No members access')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Members page')).toBeNull();
  });

  it('sends a platform context to its own workspace', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: { permissions: ['member.view'], permission_scopes: [] },
      context: { module: { id: 'platform-administration', name: 'Platform Administration' } },
    });
    await expect(show()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/platform-admin');
  });

  it('passes an unresolved context through to the authenticated layout', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({ kind: 'missing' });
    await show();
    expect(screen.getByText('Members page')).toBeInTheDocument();
  });
});
