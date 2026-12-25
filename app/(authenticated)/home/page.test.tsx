import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders, screen } from '@/test/test-utils';

const mocks = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  getAuthenticatedUser: vi.fn(),
  readOrganisationAccess: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: mocks.getCurrentContextProfile,
}));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: mocks.getAuthenticatedUser,
}));
vi.mock('@/modules/home/organisations-service', () => ({
  readOrganisationAccess: mocks.readOrganisationAccess,
}));
// Async server components don't render here: each stands in for itself (their tests pin the reads).
vi.mock('@/modules/home/components/waiting-work', () => ({
  WaitingLine: ({ description }: { description: string }) => description,
  WaitingAction: () => null,
}));
vi.mock('@/modules/home/components/greeting', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/home/components/greeting')>()),
  BusinessDay: () => <p>Business day line</p>,
}));

const { default: HomePage } = await import('./page');

interface Options {
  fullName?: string | null;
  branch?: { id: string; name: string } | null;
  branches?: unknown[];
  moduleId?: string;
}

function resolved(permissions: string[], options: Options = {}) {
  const { fullName = 'Jane Muthoni', branch = null, branches = [], moduleId } = options;
  mocks.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    context: {
      module: { id: moduleId ?? 'administration' },
      organization: { id: 'organisation-1', name: 'Greenfield SACCO' },
      branch,
    },
    profile: {
      full_name: fullName,
      email: 'jane@greenfield.example',
      branches,
      permissions,
      permission_scopes: permissionScopes(permissions),
    },
  });
}
const show = async () => renderWithProviders(<>{await HomePage()}</>);
const missing = /Something missing\?/;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readOrganisationAccess.mockResolvedValue({ platform: null, hasOthers: false });
});

describe('HomePage', () => {
  it('greets the person, names the branch and institution, and lists their modules', async () => {
    resolved(['member.view', 'user.view', 'business_date.view'], {
      branch: { id: 'b', name: 'Head Office' },
    });
    await show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Jane');
    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent === "You're working in Head Office at Greenfield SACCO.",
      ),
    ).toBeVisible();
    expect(screen.getByText('Business day line')).toBeVisible();
    expect(
      screen.getByRole('list', { name: 'Where would you like to work?' }).children,
    ).toHaveLength(2);
    expect(screen.getByText(missing)).toBeVisible();
    expect(screen.queryByText(/Accounting/)).not.toBeInTheDocument();
  });

  it('works across all branches, with no name and no business date to show', async () => {
    resolved(['user.view'], { fullName: ' ' });
    await show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome');
    expect(
      screen.getByText(
        (_, element) =>
          element?.textContent === "You're working across all branches of Greenfield SACCO.",
      ),
    ).toBeVisible();
    expect(screen.queryByText('Business day line')).not.toBeInTheDocument();
  });

  it('tells someone without permissions what to do', async () => {
    resolved([]);
    await show();
    expect(
      screen.getByRole('region', { name: "You're signed in. You just need permissions." }),
    ).toHaveTextContent('Tell them you sign in as jane@greenfield.example.');
    expect(screen.getByRole('button', { name: 'Check again' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /Switch organisation/ })).not.toBeInTheDocument();
    expect(screen.queryByText(missing)).not.toBeInTheDocument();
  });

  it.each([
    ['organisation', { hasOthers: true }, []],
    ['branch', { hasOthers: false }, [{}, {}]],
  ])('offers them another %s they have', async (_, access, branches) => {
    resolved([], { branches });
    mocks.readOrganisationAccess.mockResolvedValue({ platform: null, ...access });
    await show();
    expect(screen.getByRole('link', { name: 'Switch organisation or branch' })).toHaveAttribute(
      'href',
      '/select-context?next=/start',
    );
  });

  it('sends the platform context to its own workspace', async () => {
    resolved(['tenant.view'], { moduleId: 'platform-administration' });
    await expect(HomePage()).rejects.toThrow('redirect /platform-admin');
  });
});
