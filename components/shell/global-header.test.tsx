import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { PhoneViewport } from '@/test/phone-viewport';
import { renderWithProviders } from '@/test/test-utils';
import type { FinaxisUser } from '@/auth/auth.types';
import type { ApplicationContext } from '@/config/application-context';
import { GlobalHeader } from './global-header';
import { ApplicationContextProvider } from './organization-context';

// A stable router object: the real Next router is memoized, and both AppSwitcher instances
// GlobalHeader renders call useRouter().
const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn(), replace: vi.fn() },
}));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return { ...actual, useRouter: () => router };
});

const USER: FinaxisUser = {
  id: 'user-1',
  name: 'Jane Muthoni',
  email: 'jane.muthoni@finaxis.test',
  permissions: [],
  roles: [],
  branches: [],
};

const CONTEXT: ApplicationContext = {
  module: { id: 'administration', name: 'Administration' },
  organization: { id: 'org-1', name: 'Umoja Teachers SACCO' },
  branch: { id: 'branch-1', name: 'Westlands Branch' },
};

const ADMINISTRATION_WORKSPACE = { id: 'administration', name: 'Administration' } as const;
const ACCOUNTING_WORKSPACE = { id: 'accounting', name: 'Accounting' } as const;

function renderHeader(onOpenNavigation = vi.fn(), onOpenContextSwitcher = vi.fn(), phone = false) {
  const header = (
    <ApplicationContextProvider value={CONTEXT}>
      <GlobalHeader
        user={USER}
        platformOrganisationId="platform"
        workspace={ADMINISTRATION_WORKSPACE}
        onOpenNavigation={onOpenNavigation}
        onOpenContextSwitcher={onOpenContextSwitcher}
        openModules={['administration']}
      />
    </ApplicationContextProvider>
  );
  renderWithProviders(phone ? <PhoneViewport>{header}</PhoneViewport> : header);
  return onOpenNavigation;
}

describe('GlobalHeader', () => {
  it('shows the workspace, organisation, branch, and account identity', () => {
    renderHeader();

    expect(
      screen.getByRole('button', { name: /current workspace: administration/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Umoja Teachers SACCO')).toBeInTheDocument();
    expect(screen.getByText('Westlands Branch')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'JM Jane Muthoni jane.muthoni@finaxis.test' }),
    ).toBeInTheDocument();
  });

  it('keeps the organisation and the branch apart in the context button, as its name says them', () => {
    renderHeader();

    // axe's label-in-name rule (WCAG 2.5.3) reads the two names as one word when no space separates
    // their spans, and then finds neither in the button's name.
    const button = screen.getByRole('button', { name: /switch organisation or branch/i });
    expect(button.textContent).toBe('Umoja Teachers SACCO Westlands Branch');
    expect(button).toHaveAccessibleName(
      'Switch organisation or branch. Current: Umoja Teachers SACCO, Westlands Branch',
    );
  });

  it('opens the context switcher', async () => {
    const user = userEvent.setup();
    const onOpenContextSwitcher = vi.fn();
    renderHeader(vi.fn(), onOpenContextSwitcher);

    await user.click(screen.getByRole('button', { name: /switch organisation or branch/i }));
    expect(onOpenContextSwitcher).toHaveBeenCalledTimes(1);
  });

  it('opens the mobile navigation', async () => {
    const user = userEvent.setup();
    // The button is phone-only (hidden from `md`).
    const onOpenNavigation = renderHeader(vi.fn(), vi.fn(), true);

    await user.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(onOpenNavigation).toHaveBeenCalledTimes(1);
  });

  it('keeps the theme and app-switcher controls and has no placeholder notifications', () => {
    renderHeader();

    expect(screen.getByRole('button', { name: /theme/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch application' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /notifications/i })).not.toBeInTheDocument();
  });

  it('shows All branches for an institution-level context', () => {
    renderWithProviders(
      <ApplicationContextProvider value={{ ...CONTEXT, branch: null }}>
        <GlobalHeader
          user={USER}
          platformOrganisationId="platform"
          workspace={ADMINISTRATION_WORKSPACE}
          onOpenNavigation={vi.fn()}
          onOpenContextSwitcher={vi.fn()}
          openModules={['administration']}
        />
      </ApplicationContextProvider>,
    );

    expect(screen.getByText('All branches')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /switch organisation or branch.*all branches/i }),
    ).toBeInTheDocument();
  });

  it('renders the business date slot', () => {
    renderWithProviders(
      <ApplicationContextProvider value={CONTEXT}>
        <GlobalHeader
          user={USER}
          platformOrganisationId="platform"
          workspace={ADMINISTRATION_WORKSPACE}
          onOpenNavigation={vi.fn()}
          onOpenContextSwitcher={vi.fn()}
          businessDate={<span>Business date slot</span>}
          openModules={['administration']}
        />
      </ApplicationContextProvider>,
    );
    expect(screen.getByText('Business date slot')).toBeInTheDocument();
  });

  it('renders the notifications slot', () => {
    renderWithProviders(
      <ApplicationContextProvider value={CONTEXT}>
        <GlobalHeader
          user={USER}
          platformOrganisationId="platform"
          workspace={ADMINISTRATION_WORKSPACE}
          onOpenNavigation={vi.fn()}
          onOpenContextSwitcher={vi.fn()}
          notifications={<span>Notifications slot</span>}
          openModules={['administration']}
        />
      </ApplicationContextProvider>,
    );
    expect(screen.getByText('Notifications slot')).toBeInTheDocument();
  });

  it('names the resolved workspace, not the context module, on an accounting path', () => {
    renderWithProviders(
      <ApplicationContextProvider value={CONTEXT}>
        <GlobalHeader
          user={USER}
          platformOrganisationId="platform"
          workspace={ACCOUNTING_WORKSPACE}
          onOpenNavigation={vi.fn()}
          onOpenContextSwitcher={vi.fn()}
          openModules={['administration']}
        />
      </ApplicationContextProvider>,
    );

    expect(
      screen.getByRole('button', { name: 'Current workspace: Accounting. Switch application' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Administration')).not.toBeInTheDocument();
  });

  it('offers the Accounting tile in the application switcher when the user views accounting', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [],
          page: {
            number: 0,
            size: 25,
            totalItems: 0,
            totalPages: 0,
            hasNext: false,
            hasPrevious: false,
          },
        }),
        { status: 200 },
      ),
    );
    renderWithProviders(
      <ApplicationContextProvider value={CONTEXT}>
        <GlobalHeader
          user={USER}
          platformOrganisationId="platform"
          workspace={ADMINISTRATION_WORKSPACE}
          onOpenNavigation={vi.fn()}
          onOpenContextSwitcher={vi.fn()}
          openModules={['administration', 'accounting']}
        />
      </ApplicationContextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Switch application' }));

    expect(await screen.findByRole('button', { name: /^Accounting/ })).toBeVisible();
  });
});
