import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { PhoneViewport } from '@/test/phone-viewport';
import { renderWithProviders } from '@/test/test-utils';
import type { FinaxisUser } from '@/auth/auth.types';
import type { ApplicationContext } from '@/config/application-context';
import { AppShell } from './app-shell';

// A stable router object: the real Next router is memoized, and the context dialog's load
// effect depends on `[open, router]`, so a fresh object per render would re-run it every render.
const { router, pathname } = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn(), replace: vi.fn() },
  pathname: { value: '/platform-admin' },
}));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return { ...actual, usePathname: () => pathname.value, useRouter: () => router };
});

beforeEach(() => {
  pathname.value = '/platform-admin';
});

const USER: FinaxisUser = {
  id: 'user-1',
  name: 'Jane Muthoni',
  email: 'jane.muthoni@finaxis.test',
  permissions: [],
  roles: [],
  branches: [],
};

const PLATFORM: ApplicationContext = {
  module: { id: 'platform-administration', name: 'Platform Administration' },
  organization: { id: 'platform', name: 'Platform' },
  branch: { id: 'ops', name: 'Platform Operations' },
};

const ADMINISTRATION: ApplicationContext = {
  module: { id: 'administration', name: 'Administration' },
  organization: { id: 'org-1', name: 'Umoja Teachers SACCO' },
  branch: { id: 'branch-1', name: 'Westlands Branch' },
};

describe('AppShell', () => {
  it('renders the module navigation filtered by permissions, the page, and the footer', () => {
    renderWithProviders(
      <AppShell
        user={USER}
        context={PLATFORM}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration']}
      >
        <div>Page content</div>
      </AppShell>,
    );

    expect(screen.getByText('Page content')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Overview' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'SACCO institutions' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Finaxis');
  });

  it('shows gated items when the user holds the permission', () => {
    renderWithProviders(
      <AppShell
        user={{ ...USER, permissions: ['tenant.view'] }}
        context={PLATFORM}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getAllByRole('link', { name: 'SACCO institutions' }).length).toBeGreaterThan(0);
  });

  // BG-03: at All branches a branch-scoped branch.view isn't in `permissions`, but the branch list
  // answers it, so the layout's server-computed `heldAtAnyBranch` lists branch.view and shows Branches.
  it('shows Branches at All branches when the layout says branch.view is held at a branch', () => {
    const atAllBranches = { ...ADMINISTRATION, branch: null };
    const { unmount } = renderWithProviders(
      <AppShell
        user={USER}
        context={atAllBranches}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );
    expect(screen.queryByRole('link', { name: 'Branches' })).not.toBeInTheDocument();
    unmount();

    renderWithProviders(
      <AppShell
        user={USER}
        context={atAllBranches}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        heldAtAnyBranch={['branch.view']}
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );
    expect(screen.getAllByRole('link', { name: 'Branches' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Users & access' })).not.toBeInTheDocument();
  });

  it('shows the Accounting navigation, and no Administration one, on an accounting path', () => {
    pathname.value = '/accounting';
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration', 'accounting']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByRole('navigation', { name: 'Accounting' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/accounting');
    expect(screen.queryByRole('navigation', { name: 'Administration' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Current workspace: Accounting. Switch application' }),
    ).toBeInTheDocument();
  });

  it('shows the Administration navigation on an administration path, not Accounting', () => {
    pathname.value = '/admin';
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration', 'accounting']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByRole('navigation', { name: 'Administration' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Accounting' })).not.toBeInTheDocument();
  });

  it('renders the accounting notifications slot on an accounting path', () => {
    pathname.value = '/accounting';
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        notifications={{
          administration: <span>Tenant node</span>,
          accounting: <span>Accounting node</span>,
        }}
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByText('Accounting node')).toBeInTheDocument();
    expect(screen.queryByText('Tenant node')).not.toBeInTheDocument();
  });

  it('shows the Members navigation and notifications on a members path', () => {
    pathname.value = '/members';
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        heldAtAnyBranch={['member.view']}
        notifications={{ members: <span>Members node</span> }}
        openModules={['administration', 'members']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByRole('navigation', { name: 'Members' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/members');
    expect(screen.getByText('Members node')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Current workspace: Members. Switch application' }),
    ).toBeInTheDocument();
  });

  it('leaves the rail and the workspace name out on Home, and keeps the switcher', () => {
    pathname.value = '/home';
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['members']}
        notifications={{ home: <span>Home node</span> }}
        search={{ home: <span>Home search</span> }}
        businessDate={<span>Business date chip</span>}
      >
        <div />
      </AppShell>,
    );

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open navigation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Current workspace/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Business date chip')).not.toBeInTheDocument();
    expect(screen.getByText('Home node')).toBeInTheDocument();
    expect(screen.getByText('Home search')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch application' })).toBeInTheDocument();
  });

  it.each([
    ['/admin', ADMINISTRATION, '/home'],
    ['/platform-admin', PLATFORM, undefined],
  ])(
    'lists Home first in a module, and not in the platform workspace: %s',
    (path, context, href) => {
      pathname.value = path;
      renderWithProviders(
        <AppShell
          user={USER}
          context={context}
          initialNavCollapsed={false}
          platformOrganisationId="platform"
          openModules={['administration']}
        >
          <div />
        </AppShell>,
      );

      const home = screen.queryByRole('link', { name: 'Home' });
      if (href) expect(home).toHaveAttribute('href', href);
      else expect(home).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Finaxis home/ })).toHaveAttribute(
        'href',
        href ?? '/platform-admin',
      );
    },
  );

  it('persists the collapse preference in a cookie', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell
        user={USER}
        context={PLATFORM}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    await user.click(screen.getByRole('button', { name: 'Collapse navigation' }));

    expect(document.cookie).toContain('finaxis_nav=collapsed');
    expect(screen.getByRole('button', { name: 'Expand navigation' })).toBeInTheDocument();
  });

  it('clears the collapse cookie when the rail expands again', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell
        user={USER}
        context={PLATFORM}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    await user.click(screen.getByRole('button', { name: 'Collapse navigation' }));
    expect(document.cookie).toContain('finaxis_nav=collapsed');

    await user.click(screen.getByRole('button', { name: 'Expand navigation' }));

    expect(document.cookie).not.toContain('finaxis_nav');
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toBeInTheDocument();
  });

  it('opens the mobile navigation drawer from the header button', async () => {
    const user = userEvent.setup();
    // The header button and the temporary drawer are phone-only (hidden from `md`).
    renderWithProviders(
      <PhoneViewport>
        <AppShell
          user={USER}
          context={PLATFORM}
          initialNavCollapsed={false}
          platformOrganisationId="platform"
          openModules={['administration']}
        >
          <div />
        </AppShell>
      </PhoneViewport>,
    );

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open navigation' }));

    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('shows only the platform notifications node in a platform context', () => {
    renderWithProviders(
      <AppShell
        user={USER}
        context={PLATFORM}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        notifications={{
          administration: <span>Tenant node</span>,
          'platform-administration': <span>Platform node</span>,
        }}
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByText('Platform node')).toBeInTheDocument();
    expect(screen.queryByText('Tenant node')).not.toBeInTheDocument();
  });

  it('shows only the tenant notifications node in an administration context', () => {
    renderWithProviders(
      <AppShell
        user={USER}
        context={ADMINISTRATION}
        initialNavCollapsed={false}
        platformOrganisationId="platform"
        notifications={{
          administration: <span>Tenant node</span>,
          'platform-administration': <span>Platform node</span>,
        }}
        openModules={['administration']}
      >
        <div />
      </AppShell>,
    );

    expect(screen.getByText('Tenant node')).toBeInTheDocument();
    expect(screen.queryByText('Platform node')).not.toBeInTheDocument();
  });
});
