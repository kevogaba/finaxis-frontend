import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { REQUEST_PATHNAME_HEADER } from '@/auth/auth.types';

const { profileToFinaxisUser, renderedShell } = vi.hoisted(() => ({
  profileToFinaxisUser: vi.fn((profile: Record<string, unknown>, _fallbackUser: unknown) => {
    return {
      branches: [{ id: 'branch-1', name: 'Headquarters' }],
      email: profile.email,
      id: profile.user_id,
      image: undefined,
      name: profile.full_name,
      organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      permissions: (profile.permissions as string[] | undefined) ?? [],
      tenantPermissions: (profile.tenantPermissions as string[] | undefined) ?? [],
      roles: ['Branch Teller'],
      username: undefined,
    };
  }),
  renderedShell: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => Promise.resolve({ get: () => undefined })),
  headers: vi.fn(() => new Headers()),
}));

vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: 'platform-org' },
}));

const getAuthenticatedUser = vi.fn();
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: (...args: unknown[]) => getAuthenticatedUser(...args) as unknown,
}));

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: (...args: unknown[]) => getCurrentContextProfile(...args) as unknown,
  profileToFinaxisUser: (profile: Record<string, unknown>, fallbackUser: unknown) =>
    profileToFinaxisUser(profile, fallbackUser) as unknown,
}));

vi.mock('@/modules/administration/business-date/components/business-date-indicator', () => ({
  BusinessDateIndicator: () => null,
}));

vi.mock('@/components/shell/app-shell', () => ({
  AppShell: ({
    children,
    context,
    initialNavCollapsed,
    platformOrganisationId,
    user,
    businessDate,
    notifications,
    heldAtAnyBranch,
    openModules,
    search,
  }: {
    children: React.ReactNode;
    context: unknown;
    initialNavCollapsed: boolean;
    platformOrganisationId: unknown;
    user: unknown;
    businessDate: unknown;
    notifications: unknown;
    heldAtAnyBranch: unknown;
    openModules: unknown;
    search: { home: unknown };
  }) => {
    renderedShell({
      context,
      initialNavCollapsed,
      platformOrganisationId,
      user,
      businessDate,
      notifications,
      heldAtAnyBranch,
      openModules,
      searchesFromHome: search.home !== null,
    });
    return children;
  },
}));

const { default: AuthenticatedLayout } = await import('./layout');

describe('AuthenticatedLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders children when a session is present', async () => {
    const user = {
      id: 'user-1',
      name: 'Jane Muthoni',
      email: 'jane.muthoni@finaxis.test',
      roles: [],
      branches: [],
    };
    getAuthenticatedUser.mockResolvedValueOnce(user);
    const profile = {
      branches: [{ id: 'branch-1', code: 'HQ', name: 'Headquarters', status: 'ACTIVE' }],
      email: 'backend.jane@finaxis.test',
      full_name: 'Jane Backend',
      keycloak_subject: 'keycloak-subject',
      membership: { id: 'membership-1', status: 'ACTIVE' },
      organisation: {
        code: 'FINAXIS',
        id: 'organisation-1',
        name: 'Finaxis Holdings',
        status: 'ACTIVE',
      },
      permissions: [],
      roles: [{ id: 'role-1', code: 'BRANCH_TELLER', name: 'Branch Teller', status: 'ACTIVE' }],
      selected_branch: { id: 'branch-1', code: 'HQ', name: 'Headquarters', status: 'ACTIVE' },
      user_id: 'backend-user-1',
    };
    getCurrentContextProfile.mockResolvedValueOnce({
      context: {
        branch: { id: 'branch-1', name: 'Headquarters' },
        module: { id: 'administration', name: 'Administration' },
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      },
      kind: 'resolved',
      profile,
    });

    const ui = await AuthenticatedLayout({ children: <div>Protected content</div> });
    render(ui);

    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
    expect(renderedShell).toHaveBeenCalledWith({
      context: {
        branch: { id: 'branch-1', name: 'Headquarters' },
        module: { id: 'administration', name: 'Administration' },
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      },
      initialNavCollapsed: false,
      platformOrganisationId: 'platform-org',
      user: {
        branches: [{ id: 'branch-1', name: 'Headquarters' }],
        email: 'backend.jane@finaxis.test',
        id: 'backend-user-1',
        image: undefined,
        name: 'Jane Backend',
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
        permissions: [],
        tenantPermissions: [],
        roles: ['Branch Teller'],
        username: undefined,
      },
      businessDate: null,
      notifications: expect.objectContaining({
        home: expect.anything(),
        administration: expect.anything(),
        'platform-administration': expect.anything(),
        accounting: expect.anything(),
        members: expect.anything(),
      }),
      heldAtAnyBranch: [],
      openModules: [],
      searchesFromHome: false,
    });
    expect(profileToFinaxisUser).toHaveBeenCalledWith(profile, user);
  });

  // BG-03: the target-aware reads (GET /branches, the journal and report reads) answer a
  // branch-scoped grant at All branches, where it isn't in the selected context's permissions. Only
  // the codes held anywhere reach the shell, never the branch ids.
  it.each([
    [
      'branch.view held at a branch only',
      [],
      [{ code: 'branch.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      ['branch.view'],
    ],
    [
      'branch.view held tenant-wide',
      ['branch.view'],
      [{ code: 'branch.view', scope: 'TENANT' }],
      ['branch.view'],
    ],
    [
      'branch.view held at no branch',
      [],
      [{ code: 'branch.view', scope: 'BRANCH', branch_ids: [] }],
      [],
    ],
    ['branch.view not held', [], [], []],
    [
      'journal.view held at a branch only',
      [],
      [{ code: 'journal.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      ['journal.view'],
    ],
    [
      'accounting_report.view held at a branch only',
      [],
      [{ code: 'accounting_report.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      ['accounting_report.view'],
    ],
    [
      'member.view held at a branch only',
      [],
      [{ code: 'member.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      ['member.view'],
    ],
    [
      'gl_account.view held at a branch only (not a target-aware read)',
      [],
      [{ code: 'gl_account.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      [],
    ],
    [
      'branch.view at a branch and journal.view tenant-wide',
      ['journal.view'],
      [
        { code: 'branch.view', scope: 'BRANCH', branch_ids: ['b-2'] },
        { code: 'journal.view', scope: 'TENANT' },
      ],
      ['branch.view', 'journal.view'],
    ],
  ])(
    'lists the target-aware codes held anywhere when %s',
    async (_label, permissions, permissionScopes, heldAtAnyBranch) => {
      getAuthenticatedUser.mockResolvedValueOnce({
        id: 'user-1',
        name: 'Jane Muthoni',
        email: 'jane.muthoni@finaxis.test',
        roles: [],
        branches: [],
      });
      getCurrentContextProfile.mockResolvedValueOnce({
        kind: 'resolved',
        context: {
          branch: null,
          module: { id: 'administration', name: 'Administration' },
          organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
        },
        profile: {
          user_id: 'u',
          full_name: 'Jane',
          email: 'j@x',
          branches: [],
          roles: [],
          permissions,
          permission_scopes: permissionScopes,
        },
      });

      render(await AuthenticatedLayout({ children: <div /> }));

      expect(renderedShell).toHaveBeenCalledWith(expect.objectContaining({ heldAtAnyBranch }));
    },
  );

  it.each([
    [
      'a branch-scoped journal.view only',
      [],
      [{ code: 'journal.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
      'administration',
      true,
    ],
    [
      'a tenant-wide gl_account.view',
      ['gl_account.view'],
      [{ code: 'gl_account.view', scope: 'TENANT' }],
      'administration',
      true,
    ],
    ['no accounting code', ['user.view'], [], 'administration', false],
    // The platform context can't call tenant accounting routes, so it never shows the workspace.
    [
      'a platform context holding gl_account.view',
      ['gl_account.view'],
      [{ code: 'gl_account.view', scope: 'TENANT' }],
      'platform-administration',
      false,
    ],
  ])(
    'tells the shell whether accounting is viewable when %s',
    async (_label, permissions, permissionScopes, moduleId, viewsAccounting) => {
      getAuthenticatedUser.mockResolvedValueOnce({
        id: 'user-1',
        name: 'Jane Muthoni',
        email: 'jane.muthoni@finaxis.test',
        roles: [],
        branches: [],
      });
      getCurrentContextProfile.mockResolvedValueOnce({
        kind: 'resolved',
        context: {
          branch: null,
          module: { id: moduleId, name: 'Workspace' },
          organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
        },
        profile: {
          user_id: 'u',
          full_name: 'Jane',
          email: 'j@x',
          branches: [],
          roles: [],
          permissions,
          permission_scopes: permissionScopes,
        },
      });

      render(await AuthenticatedLayout({ children: <div /> }));

      const { openModules } = renderedShell.mock.lastCall?.[0] as { openModules: string[] };
      expect(openModules.includes('accounting')).toBe(viewsAccounting);
    },
  );

  it.each([
    ['user.view', true],
    // Beside a module of their own, branches alone earn no Administration card, so no search.
    ['branch.view', false],
  ])('offers the search on Home beside members and %s: %s', async (code, searchesFromHome) => {
    getAuthenticatedUser.mockResolvedValueOnce({ id: 'u', name: 'J', email: '', branches: [] });
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      context: {
        branch: null,
        module: { id: 'administration', name: 'Administration' },
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      },
      profile: {
        user_id: 'u',
        full_name: 'Jane',
        email: 'j@x',
        branches: [],
        roles: [],
        permissions: [code, 'member.view'],
        permission_scopes: [
          { code, scope: 'TENANT' },
          { code: 'member.view', scope: 'TENANT' },
        ],
      },
    });

    render(await AuthenticatedLayout({ children: <div /> }));

    expect(renderedShell).toHaveBeenCalledWith(
      expect.objectContaining({ searchesFromHome, openModules: ['members', 'administration'] }),
    );
  });

  it.each([
    ['administration', true],
    // The platform context can't call the tenant's member routes.
    ['platform-administration', false],
  ])(
    'tells the shell whether members are viewable, from a branch grant, in %s: %s',
    async (moduleId, viewsMembers) => {
      getAuthenticatedUser.mockResolvedValueOnce({
        id: 'user-1',
        name: 'Jane Muthoni',
        email: 'jane.muthoni@finaxis.test',
        roles: [],
        branches: [],
      });
      getCurrentContextProfile.mockResolvedValueOnce({
        kind: 'resolved',
        context: {
          branch: null,
          module: { id: moduleId, name: 'Workspace' },
          organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
        },
        profile: {
          user_id: 'u',
          full_name: 'Jane',
          email: 'j@x',
          branches: [],
          roles: [],
          permissions: [],
          permission_scopes: [{ code: 'member.view', scope: 'BRANCH', branch_ids: ['b-2'] }],
        },
      });

      render(await AuthenticatedLayout({ children: <div /> }));

      const { openModules } = renderedShell.mock.lastCall?.[0] as { openModules: string[] };
      expect(openModules.includes('members')).toBe(viewsMembers);
    },
  );

  it.each([
    ['administration', ['business_date.view'], ['business_date.view'], true],
    ['administration', [], [], false],
    // The read is checked tenant-wide (BG-33).
    ['administration', ['business_date.view'], [], false],
    ['platform-administration', ['business_date.view'], ['business_date.view'], false],
  ])(
    'module %s with %j (tenant-wide %j) shows the business date: %s',
    async (moduleId, permissions, tenantPermissions, shown) => {
      getAuthenticatedUser.mockResolvedValueOnce({
        id: 'user-1',
        name: 'Jane Muthoni',
        email: 'jane.muthoni@finaxis.test',
        roles: [],
        branches: [],
      });
      getCurrentContextProfile.mockResolvedValueOnce({
        kind: 'resolved',
        context: {
          branch: null,
          module: { id: moduleId, name: 'Workspace' },
          organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
        },
        profile: {
          user_id: 'u',
          full_name: 'Jane',
          email: 'j@x',
          branches: [],
          roles: [],
          permissions,
          tenantPermissions,
        },
      });

      render(await AuthenticatedLayout({ children: <div /> }));

      const props = renderedShell.mock.calls[0]?.[0] as { businessDate: unknown };
      expect(props.businessDate !== null).toBe(shown);
    },
  );

  it('redirects to /login with reason=session_expired when there is no session', async () => {
    getAuthenticatedUser.mockResolvedValueOnce(null);

    await expect(AuthenticatedLayout({ children: <div>Protected content</div> })).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(redirect).toHaveBeenCalledWith('/login?reason=session_expired');
    expect(getCurrentContextProfile).not.toHaveBeenCalled();
    expect(renderedShell).not.toHaveBeenCalled();
  });

  it('redirects to context selection without rendering the shell when no valid context resolves', async () => {
    getAuthenticatedUser.mockResolvedValueOnce({
      id: 'user-1',
      name: 'Jane Muthoni',
      email: 'jane.muthoni@finaxis.test',
      roles: [],
      branches: [],
    });
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'redirect-to-context-selection',
      reason: 'missing-context-token',
    });

    await expect(AuthenticatedLayout({ children: <div>Protected content</div> })).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(redirect).toHaveBeenCalledWith('/select-context');
    expect(renderedShell).not.toHaveBeenCalled();
  });

  it('preserves the originally requested path through context selection', async () => {
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ [REQUEST_PATHNAME_HEADER]: '/admin/users' }),
    );
    getAuthenticatedUser.mockResolvedValueOnce({
      id: 'user-1',
      name: 'Jane Muthoni',
      email: 'jane.muthoni@finaxis.test',
      roles: [],
      branches: [],
    });
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'redirect-to-context-selection',
      reason: 'missing-context-token',
    });

    await expect(AuthenticatedLayout({ children: <div>Protected content</div> })).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(redirect).toHaveBeenCalledWith('/select-context?next=%2Fadmin%2Fusers');
  });

  it('passes a collapsed rail preference from the cookie', async () => {
    const { cookies } = await import('next/headers');
    vi.mocked(cookies).mockResolvedValueOnce({
      get: (name: string) => (name === 'finaxis_nav' ? { name, value: 'collapsed' } : undefined),
    } as unknown as Awaited<ReturnType<typeof cookies>>);
    getAuthenticatedUser.mockResolvedValueOnce({
      id: 'user-1',
      name: 'Jane Muthoni',
      email: 'jane.muthoni@finaxis.test',
      roles: [],
      branches: [],
    });
    getCurrentContextProfile.mockResolvedValueOnce({
      context: {
        branch: { id: 'branch-1', name: 'Headquarters' },
        module: { id: 'administration', name: 'Administration' },
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      },
      kind: 'resolved',
      profile: {
        user_id: 'u',
        full_name: 'Jane',
        email: 'j@x',
        branches: [],
        roles: [],
        permissions: [],
      },
    });

    render(await AuthenticatedLayout({ children: <div /> }));

    expect(renderedShell).toHaveBeenCalledWith(
      expect.objectContaining({ initialNavCollapsed: true }),
    );
  });

  it('treats a tampered cookie value as expanded rather than collapsed', async () => {
    const { cookies } = await import('next/headers');
    vi.mocked(cookies).mockResolvedValueOnce({
      get: (name: string) => (name === 'finaxis_nav' ? { name, value: 'COLLAPSED' } : undefined),
    } as unknown as Awaited<ReturnType<typeof cookies>>);
    getAuthenticatedUser.mockResolvedValueOnce({
      id: 'user-1',
      name: 'Jane Muthoni',
      email: 'jane.muthoni@finaxis.test',
      roles: [],
      branches: [],
    });
    getCurrentContextProfile.mockResolvedValueOnce({
      context: {
        branch: { id: 'branch-1', name: 'Headquarters' },
        module: { id: 'administration', name: 'Administration' },
        organization: { id: 'organisation-1', name: 'Finaxis Holdings' },
      },
      kind: 'resolved',
      profile: {
        user_id: 'u',
        full_name: 'Jane',
        email: 'j@x',
        branches: [],
        roles: [],
        permissions: [],
      },
    });

    render(await AuthenticatedLayout({ children: <div /> }));

    expect(renderedShell).toHaveBeenCalledWith(
      expect.objectContaining({ initialNavCollapsed: false }),
    );
  });
});
