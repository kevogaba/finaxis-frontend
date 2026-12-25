import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { SelectedContextProfile } from '@/auth/context-service';
import {
  accountScopeNote,
  OWN_ACCOUNT,
} from '@/modules/platform-administration/users/account-rules';
import { renderWithProviders } from '@/test/test-utils';

// A real SelectedContextProfile, checked by the type: the context could not be resolved.
const CONTEXT_NOT_SELECTED = {
  kind: 'redirect-to-context-selection',
  reason: 'invalid-context',
} satisfies SelectedContextProfile;

// Lettered, so their upper-case forms differ from them (Ruling 4).
const USER = '17000000-0000-4000-8000-0000000000a7';
const ME = '17000000-0000-4000-8000-0000000000ef'; // the signed-in platform administrator
const PLATFORM = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ALL_CODES = [
  'user.view',
  'tenant.view',
  'user.suspend',
  'user.activate',
  'user.deactivate',
  'user.update',
];
const EYEBROW = 'Platform administration · User';
const ACME = '17000000-0000-4000-8000-0000000000ac';

// Every read the platform's user pages could make, so "only through getGlobalUser" is checked
// against all of them at once: a read added later through another service must be listed here.
const reads = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  getGlobalUser: vi.fn(),
  getInstitutionUser: vi.fn(),
  listInstitutionUsers: vi.fn(),
  listPlatformUsers: vi.fn(),
  getTenant: vi.fn(),
}));
const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => redirect(to) as unknown,
  usePathname: () => `/platform-admin/users/${USER}`,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: (...args: unknown[]) =>
    reads.getCurrentContextProfile(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/users/global-user-service', () => ({
  getGlobalUser: (...args: unknown[]) => reads.getGlobalUser(...args) as unknown,
}));
// A literal: vi.mock is hoisted above the constants.
vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: '00000000-0000-0000-0000-000000000000' },
}));
vi.mock('@/modules/platform-administration/users/institution-user-service', () => ({
  getInstitutionUser: (...args: unknown[]) => reads.getInstitutionUser(...args) as unknown,
  listInstitutionUsers: (...args: unknown[]) => reads.listInstitutionUsers(...args) as unknown,
  listPlatformUsers: (...args: unknown[]) => reads.listPlatformUsers(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/tenants/tenant-service', () => ({
  getTenant: (...args: unknown[]) => reads.getTenant(...args) as unknown,
}));
// The hero's dialogs import the Server Actions; nothing here submits one.
vi.mock('@/modules/platform-administration/users/account-actions', () => ({
  updateProfile: vi.fn(),
  deactivateAccount: vi.fn(),
  reactivateAccount: vi.fn(),
  suspendAccount: vi.fn(),
}));

const { default: PlatformUserPage } = await import('./page');

interface Setup {
  permissions?: string[];
  /** The signed-in user's own id, as `/auth/me` reports it. */
  signedInAs?: string;
  userStatus?: string;
  phoneE164?: string | null;
  lastLoginAt?: string | null;
  memberships?: readonly object[];
  /** The full count; defaults to the memberships listed. */
  membershipCount?: number;
  /** What the user read rejects with, when it fails. */
  user?: Error;
}

/** Programs the reads the page makes. A test names only what it varies. */
function setup({
  permissions = ALL_CODES,
  signedInAs = ME,
  userStatus = 'ACTIVE',
  phoneE164 = '+254712000140',
  lastLoginAt = '2026-11-25T09:30:00Z',
  memberships = [
    membership(ACME, 'Acme SACCO', 'acme', 'STAFF', 'ACTIVE'),
    membership(PLATFORM, 'Finaxis Platform', 'platform', 'ADMIN', 'ACTIVE'),
  ],
  membershipCount = memberships.length,
  user,
}: Setup = {}) {
  reads.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      permissions,
      // Each code held tenant-wide, as the platform operator's are.
      permission_scopes: permissions.map((code) => ({ code, scope: 'TENANT' })),
      user_id: signedInAs,
    },
    context: { organization: { id: PLATFORM, name: 'Platform' }, branch: null },
  });
  if (user) reads.getGlobalUser.mockRejectedValue(user);
  else {
    reads.getGlobalUser.mockResolvedValue({
      id: USER,
      username: 'esi.mensah',
      email: 'esi.mensah@platform.example',
      displayName: 'Esi Mensah',
      userStatus,
      createdAt: '2026-07-01T08:00:00Z',
      membershipCount,
      memberships,
      phoneE164,
      lastLoginAt,
    });
  }
}

function membership(
  organisationId: string,
  organisationName: string,
  tenantCode: string,
  type: string,
  status: string,
) {
  return {
    membershipId: `20000000-0000-4000-8000-${organisationId.slice(-12)}`,
    organisationId,
    organisationName,
    tenantCode,
    type,
    status,
    createdAt: '2026-08-02T08:00:00Z',
  };
}

const render = (userId = USER) => PlatformUserPage({ params: Promise.resolve({ userId }) });
async function show(userId = USER) {
  return renderWithProviders(await render(userId));
}

const button = (name: string) => screen.queryByRole('button', { name });

/** The header menu's items; none without a menu. Leaves the menu open. */
async function menuItems(): Promise<(string | null)[]> {
  const more = screen.queryByRole('button', { name: 'More actions for Esi Mensah' });
  if (!more) return [];
  await userEvent.setup().click(more);
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

/** The value beside a fact's label in the description list. */
function fact(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for ${label}`);
  return value;
}

function expectNothingRead() {
  for (const [name, read] of Object.entries(reads)) expect(read, name).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  redirect.mockImplementation((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  });
});

describe('PlatformUserPage: the record', () => {
  it('shows the account across institutions, with the platform variant of the account note', async () => {
    setup();

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Esi Mensah' })).toBeInTheDocument();
    expect(screen.getByText(EYEBROW)).toBeVisible();
    expect(screen.getByText('esi.mensah · esi.mensah@platform.example')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to users' })).toHaveAttribute(
      'href',
      '/platform-admin/users',
    );
    // The account's own note: the institution's sentence has no place on an account.
    expect(screen.getByRole('note')).toHaveTextContent(accountScopeNote('platform'));
    expect(screen.getByRole('note')).not.toHaveTextContent('Their membership here');
    // The old single-membership facts are gone.
    expect(screen.queryByText('Membership in the platform organisation')).toBeNull();
    expect(screen.queryByText('Onboarding')).toBeNull();
  });

  it('shows the phone and last sign-in, or "—" and "Never" when the platform has none', async () => {
    setup();
    const { unmount } = await show();

    expect(fact('Phone')).toHaveTextContent('+254712000140');
    expect(fact('Last sign-in')).toHaveTextContent('25 Nov 2026, 09:30 UTC');
    unmount();

    setup({ phoneE164: null, lastLoginAt: null });
    await show();

    expect(fact('Phone')).toHaveTextContent(/^—$/);
    expect(fact('Last sign-in')).toHaveTextContent(/^Never$/);
    expect(document.body.textContent).not.toMatch(/undefined|null/);
  });

  it("lists the account's institutions, each linking to the user's record there", async () => {
    setup();

    await show();

    const table = screen.getByRole('table', { name: 'Institutions' });
    expect(within(table).getByRole('link', { name: 'Acme SACCO' })).toHaveAttribute(
      'href',
      `/platform-admin/tenants/${ACME}/users/${USER}`,
    );
    // The platform organisation's membership is this record: its name is not a link to the page
    // you are on, and an institution's route never opens it.
    expect(within(table).getByText('Finaxis Platform')).toBeVisible();
    expect(within(table).queryByRole('link', { name: 'Finaxis Platform' })).toBeNull();
    expect(within(table).getAllByRole('link')).toHaveLength(1);
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByText(/Shows the newest/)).toBeNull();
  });

  it('lists the institutions as text, not links, without tenant.view tenant-wide', async () => {
    // The institution's user record reads the institution too: a link would be a refused read.
    setup({ permissions: ['user.view', 'user.suspend'] });
    await show();
    const table = screen.getByRole('table', { name: 'Institutions' });
    expect(within(table).getByText('Acme SACCO')).toBeVisible();
    expect(within(table).queryAllByRole('link')).toHaveLength(0);
  });

  it('lists the institutions as text when tenant.view is held only through a branch', async () => {
    setup();
    reads.getCurrentContextProfile.mockResolvedValue({
      kind: 'resolved',
      profile: {
        permissions: ALL_CODES,
        permission_scopes: [
          { code: 'user.view', scope: 'TENANT' },
          { code: 'tenant.view', scope: 'BRANCH', branch_ids: ['b1'] },
        ],
        user_id: ME,
      },
      context: { organization: { id: PLATFORM, name: 'Platform' }, branch: null },
    });
    await show();
    const table = screen.getByRole('table', { name: 'Institutions' });
    expect(within(table).queryAllByRole('link')).toHaveLength(0);
  });

  it('says so when the account has no memberships', async () => {
    setup({ memberships: [] });

    await show();

    expect(screen.getByText('This account has no memberships.')).toBeVisible();
    expect(screen.queryByRole('table', { name: 'Institutions' })).toBeNull();
  });

  it('notes the cap only when memberships are left out, so exactly 100 shown has no note', async () => {
    const hundred = Array.from({ length: 100 }, (_, n) =>
      membership(
        `${ACME.slice(0, -2)}${n.toString(16).padStart(2, '0')}`,
        `Inst ${n}`,
        `i${n}`,
        'STAFF',
        'ACTIVE',
      ),
    );
    setup({ memberships: hundred });
    const { unmount } = await show();

    expect(screen.queryByText(/Shows the newest/)).toBeNull();
    unmount();

    setup({ memberships: hundred, membershipCount: 150 });
    await show();

    expect(screen.getByText('Shows the newest 100 of 150 memberships.')).toBeVisible();
  });

  it('reads only through getGlobalUser, with the id as the backend knows it', async () => {
    setup();

    await show();

    expect(reads.getGlobalUser).toHaveBeenCalledTimes(1);
    expect(reads.getGlobalUser).toHaveBeenCalledWith(USER);
    // The profile is the page's one other read; no institution, directory or tenant read.
    expect(reads.getCurrentContextProfile).toHaveBeenCalledTimes(1);
    for (const name of [
      'getInstitutionUser',
      'listInstitutionUsers',
      'listPlatformUsers',
      'getTenant',
    ] as const) {
      expect(reads[name], name).not.toHaveBeenCalled();
    }
  });

  it('reads an upper-case id in lower case, and in no other (the positive control for the guard)', async () => {
    setup();

    await show(USER.toUpperCase());

    expect(reads.getGlobalUser).toHaveBeenCalledWith(USER);
    expect(JSON.stringify(reads.getGlobalUser.mock.calls)).not.toContain(USER.toUpperCase());
    expect(screen.getByRole('heading', { level: 1, name: 'Esi Mensah' })).toBeInTheDocument();
  });

  it.each([
    ['a malformed id', 'not-a-uuid'],
    ['a path-like id', '../x'],
    ['an id with a tail', `${USER}x`],
    ['an id with a prefix', `x${USER}`],
    ['an empty id', ''],
  ])('answers %s with not-found, before any read', async (_case, userId) => {
    await expect(render(userId)).rejects.toThrow('NEXT_NOT_FOUND');

    expectNothingRead();
  });

  it('answers a user the backend does not have with not-found and no record', async () => {
    setup({ user: new BackendApiError(404, { code: 'resource_not_found' }) });

    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the forbidden state, under the only h1, when the record cannot be read', async () => {
    setup({ user: new BackendApiError(403, { code: 'forbidden' }) });

    await show();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'User' })).toBeInTheDocument();
    expect(screen.getByText(EYEBROW)).toBeVisible();
    expect(screen.getByText("You don't have permission")).toBeVisible();
    expect(screen.queryByText('Something went wrong')).toBeNull();
    // Neither the hero nor its actions are shown over a record that did not load.
    expect(screen.queryByRole('link', { name: 'Back to users' })).toBeNull();
    expect(button('Suspend account')).toBeNull();
  });

  it('shows the error state, with its reference, for a 5xx, and never not-found', async () => {
    setup({ user: new BackendApiError(503, { requestId: 'req-p' }) });

    // A transient failure is not an absent record: the page renders, it does not throw not-found.
    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'User' })).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeVisible();
    expect(screen.getByText('Reference: req-p')).toBeVisible();
    expect(screen.queryByText("You don't have permission")).toBeNull();
    expect(button('Suspend account')).toBeNull();
  });

  // AGENTS.md: a page settles a read with load(), which redirects on a lost session or a stale
  // context rather than rendering a failure.
  it.each([
    ['a 401', new BackendApiError(401), '/login?reason=session_expired'],
    [
      'a stale context',
      new BackendApiError(403, { code: 'invalid_active_tenant_context' }),
      '/select-context',
    ],
  ])('redirects, rendering nothing, when the user read fails with %s', async (_n, failure, to) => {
    setup({ user: failure });

    await expect(render()).rejects.toThrow(`NEXT_REDIRECT:${to}`);

    expect(redirect).toHaveBeenCalledTimes(1);
  });
});

describe('PlatformUserPage: your own account', () => {
  it("offers no Suspend or Deactivate on your own record, comparing the profile's id with the read's", async () => {
    // The profile's id in upper case, the read's in lower: one case on both sides (Ruling 6).
    setup({ signedInAs: USER.toUpperCase() });

    await show();

    expect(screen.getAllByText(OWN_ACCOUNT)).toHaveLength(1);
    expect(button('Suspend account')).toBeNull();
    expect(await menuItems()).toEqual([]);
  });

  it("offers them on someone else's record, for a holder of every code (the control)", async () => {
    // The route names this person and so does the read; only the profile's id decides.
    setup({ signedInAs: ME });

    await show();

    expect(screen.queryByText(OWN_ACCOUNT)).toBeNull();
    expect(await menuItems()).toEqual(['Suspend account', 'Deactivate account']);
  });
});

describe('PlatformUserPage: what the holder can do', () => {
  it("offers only the actions the holder's codes allow", async () => {
    setup({ permissions: ['user.view', 'user.suspend'] });

    await show();

    expect(button('Suspend account')).toBeEnabled();
    expect(button('Deactivate account')).toBeNull();
  });

  it('offers no account action on a deactivated account', async () => {
    setup({ userStatus: 'DEACTIVATED' });

    await show();

    expect(screen.getByText('Account deactivated')).toBeVisible();
    expect(screen.queryByRole('button', { name: /account$|^More actions/ })).toBeNull();
  });

  it('shows neither actions nor a note to a holder of no account code', async () => {
    setup({ permissions: ['user.view'] });

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Esi Mensah' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /account$/ })).toBeNull();
    expect(screen.queryByText(OWN_ACCOUNT)).toBeNull();
  });

  it('shows the record with no actions, and does not throw, when the context did not resolve', async () => {
    setup();
    reads.getCurrentContextProfile.mockResolvedValue(CONTEXT_NOT_SELECTED);

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Esi Mensah' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /account$/ })).toBeNull();
  });

  it('carries the person, the rendered organisation and a minted key into each dialog (rule 6)', async () => {
    const user = userEvent.setup();
    setup();
    await show();

    await menuItems();
    await user.click(screen.getByRole('menuitem', { name: 'Suspend account' }));

    const dialog = await screen.findByRole('dialog', { name: "Suspend Esi Mensah's account?" });
    const hidden = (name: string) =>
      dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;
    expect(hidden('userId')).toBe(USER);
    expect(hidden('contextOrganisationId')).toBe(PLATFORM);
    expect(hidden('idempotencyKey')).toMatch(UUID);
  });
});

describe('PlatformUserPage: Edit profile', () => {
  it.each([
    ['user.update with its view', ALL_CODES, true],
    ['user.update without user.view', ['user.update', 'user.suspend'], false],
    ['user.view without user.update', ['user.view', 'user.suspend'], false],
  ])('offers it for %s: %s', async (_case, permissions, offered) => {
    setup({ permissions });

    await show();

    expect(button('Edit profile') !== null).toBe(offered);
  });

  it.each(['DEACTIVATED', 'ARCHIVED'])('never offers it for a %s account', async (userStatus) => {
    setup({ userStatus });

    await show();

    expect(button('Edit profile')).toBeNull();
  });

  it('does not offer it when user.update is held only through a branch grant', async () => {
    setup();
    reads.getCurrentContextProfile.mockResolvedValue({
      kind: 'resolved',
      profile: {
        permissions: ALL_CODES,
        permission_scopes: [
          ...ALL_CODES.filter((code) => code !== 'user.update').map((code) => ({
            code,
            scope: 'TENANT',
          })),
          {
            code: 'user.update',
            scope: 'BRANCH',
            branch_ids: ['22222222-2222-4222-8222-222222222222'],
          },
        ],
        user_id: ME,
      },
      context: { organization: { id: PLATFORM, name: 'Platform' }, branch: null },
    });

    await show();

    expect(button('Edit profile')).toBeNull();
    expect(await menuItems()).toContain('Suspend account');
  });

  it('offers it on your own account too: the platform has no self rule here', async () => {
    setup({ signedInAs: USER });

    await show();

    expect(button('Edit profile')).toBeEnabled();
  });

  it('opens on the current name and phone, with a minted key and the rendered organisation', async () => {
    const user = userEvent.setup();
    setup();
    await show();

    await user.click(screen.getByRole('button', { name: 'Edit profile' }));

    const dialog = await screen.findByRole('dialog', { name: "Edit Esi Mensah's profile" });
    expect(within(dialog).getByRole('textbox', { name: /Display name/ })).toHaveValue('Esi Mensah');
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('712 000140');
    const hidden = (name: string) =>
      dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;
    // The country's code stands beside the number, and the whole number is sent.
    expect(hidden('phone')).toBe('+254712000140');
    expect(hidden('userId')).toBe(USER);
    expect(hidden('contextOrganisationId')).toBe(PLATFORM);
    expect(hidden('idempotencyKey')).toMatch(UUID);
  });

  it('opens with an empty phone when none is recorded', async () => {
    const user = userEvent.setup();
    setup({ phoneE164: null });
    await show();

    await user.click(screen.getByRole('button', { name: 'Edit profile' }));

    const dialog = await screen.findByRole('dialog', { name: "Edit Esi Mensah's profile" });
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('');
    expect(within(dialog).getByText(/A phone can be changed but not removed\./)).toBeVisible();
  });
});
