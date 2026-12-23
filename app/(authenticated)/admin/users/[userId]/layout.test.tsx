import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { SELF_APPROVAL_NOTE_USERS } from '@/modules/administration/approvals/maker-checker';
import {
  accountBlockedNote,
  OWN_MEMBERSHIP,
  USER_MAKER_CHECKER_BLOCKED,
} from '@/modules/administration/users/user-rules';
import { renderWithProviders } from '@/test/test-utils';
import { permissionScopes } from '@/test/permission-scopes';
import type { SelectedContextProfile } from '@/auth/context-service';

// A real SelectedContextProfile, checked by the type: the context could not be resolved.
const CONTEXT_NOT_SELECTED = {
  kind: 'redirect-to-context-selection',
  reason: 'invalid-context',
} satisfies SelectedContextProfile;

const {
  getBranchIndex,
  getCurrentContextProfile,
  getMembership,
  getUser,
  listBranches,
  readMakerCheckerSwitch,
  redirect,
  router,
} = vi.hoisted(() => ({
  getBranchIndex: vi.fn(),
  getCurrentContextProfile: vi.fn(),
  getMembership: vi.fn(),
  getUser: vi.fn(),
  listBranches: vi.fn(),
  readMakerCheckerSwitch: vi.fn(),
  redirect: vi.fn(),
  // One stable router object, as in table-pagination-bar.test.tsx.
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => redirect(to) as unknown,
  usePathname: () => '/admin/users/10000000-0000-4000-8000-00000000000d',
  useRouter: () => router,
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/modules/administration/users/user-service', () => ({
  getMembership: (...args: unknown[]) => getMembership(...args) as unknown,
  getUser: (...args: unknown[]) => getUser(...args) as unknown,
}));
vi.mock('@/lib/api/lookups', () => ({ getBranchIndex: () => getBranchIndex() as unknown }));
vi.mock('@/modules/administration/branches/branch-service', () => ({
  listBranches: (...args: unknown[]) => listBranches(...args) as unknown,
}));
vi.mock('@/modules/administration/settings/settings-service', () => ({
  readMakerCheckerSwitch: (...args: unknown[]) => readMakerCheckerSwitch(...args) as unknown,
}));
// The hero's dialogs import the Server Actions; nothing here submits one.
vi.mock('@/modules/administration/users/membership-actions', () => ({
  approveMembership: vi.fn(),
  reactivateMembership: vi.fn(),
  resendInvitation: vi.fn(),
  retryInvitation: vi.fn(),
  revokeMembership: vi.fn(),
  suspendMembership: vi.fn(),
  updateMembership: vi.fn(),
}));

const { default: UserRecordLayout } = await import('./layout');

const FELIX = '10000000-0000-4000-8000-00000000000d';
const ME = '10000000-0000-4000-8000-0000000000aa'; // the signed-in administrator, not Felix
const VICTOR = '10000000-0000-4000-8000-000000000001'; // someone who invited Felix
const MEMBERSHIP = '10000000-0000-4000-8000-00000000000e';
const WESTLANDS = '44444444-4444-4444-8444-444444444444';
const HEAD_OFFICE = '22222222-2222-4222-8222-222222222222';
const ORG = '55555555-5555-4555-8555-555555555555';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ALL_CODES = [
  'membership.view',
  'user.approve',
  'membership.suspend',
  'membership.reactivate',
  'membership.revoke',
  'audit.view',
  'role_assignment.view',
  'branch_assignment.view',
];
const EDITOR = ['membership.update', 'membership.view'];
const without = (...codes: string[]) => ALL_CODES.filter((code) => !codes.includes(code));

interface Setup {
  permissions?: string[];
  /** Of `permissions`, the ones held only at the selected branch (BG-33). */
  branchOnly?: string[];
  selectedBranch?: { id: string; name: string } | null;
  /** Codes held only at a branch, which All branches doesn't select: in `/auth/me`'s scopes, not its
   * `permissions`. */
  elsewhere?: string[];
  /** The signed-in user's own id, as `/auth/me` reports it. */
  signedInAs?: string;
  membershipStatus?: string;
  /** The user read's `membership_type`, which decides Edit membership with the status (BG-17). */
  membershipType?: string;
  /** The ACTIVE branches Edit membership lists, and whether more follow; an Error rejects it. */
  activeBranches?: { id: string; branchName: string; branchCode: string }[] | Error;
  activeHasNext?: boolean;
  userStatus?: string;
  /** The record's inviter id (`created_by`, BG-08); null for the system, or someone hidden. */
  inviter?: string | null;
  /** `require_maker_checker_for_user_invites`, as the reader answers it. */
  switchState?: 'on' | 'off' | 'unknown';
  /** The membership's `invitation.status` (BG-11), or an Error that rejects its read. */
  invitation?: string | null | Error;
}

/** Programs every service the layout reads. A test names only what it varies. */
function setup({
  permissions = ALL_CODES,
  branchOnly = [],
  selectedBranch = null,
  elsewhere = [],
  signedInAs = ME,
  membershipStatus = 'ACTIVE',
  membershipType = 'STAFF',
  activeBranches = [
    { id: HEAD_OFFICE, branchName: 'Head Office', branchCode: 'HEAD_OFFICE' },
    { id: WESTLANDS, branchName: 'Westlands Branch', branchCode: 'WESTLANDS' },
  ],
  activeHasNext = false,
  userStatus = 'ACTIVE',
  inviter = null,
  switchState = 'on',
  invitation = 'IN_PROGRESS',
}: Setup = {}) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      permissions,
      permission_scopes: [
        ...permissionScopes(permissions, branchOnly),
        ...permissionScopes(elsewhere, elsewhere),
      ],
      user_id: signedInAs,
    },
    context: { organization: { id: ORG, name: 'Greenfield' }, branch: selectedBranch },
  });
  getUser.mockResolvedValue({
    id: FELIX,
    username: 'felix.omondi',
    email: 'felix.omondi@greenfield.example',
    displayName: 'Felix Omondi',
    membershipStatus,
    membershipType,
    userStatus,
    membershipId: MEMBERSHIP,
    createdBy: inviter === null ? null : { id: inviter, displayName: null },
  });
  readMakerCheckerSwitch.mockResolvedValue(switchState);
  if (activeBranches instanceof Error) listBranches.mockRejectedValue(activeBranches);
  else {
    listBranches.mockResolvedValue({ items: activeBranches, page: { hasNext: activeHasNext } });
  }
  getBranchIndex.mockResolvedValue(
    new Map([[WESTLANDS, { name: 'Westlands Branch', code: 'WESTLANDS' }]]),
  );
  if (invitation instanceof Error) getMembership.mockRejectedValue(invitation);
  else {
    getMembership.mockResolvedValue({
      id: MEMBERSHIP,
      status: membershipStatus,
      type: membershipType,
      primaryBranchId: WESTLANDS,
      invitation:
        invitation === null
          ? null
          : { status: invitation, attempts: 3, lastErrorCode: 'CONFLICT', updatedAt: null },
    });
  }
}

async function show(userId = FELIX, children: ReactNode = <p>Tab body</p>) {
  const element = await UserRecordLayout({ children, params: Promise.resolve({ userId }) });
  return renderWithProviders(element);
}

const hidden = (name: string, root: ParentNode) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;
const sections = () => screen.getByRole('navigation', { name: 'Felix Omondi sections' });
const tabNames = () =>
  within(sections())
    .getAllByRole('tab')
    .map((tab) => tab.textContent);
const button = (name: string) => screen.queryByRole('button', { name });
const MORE = 'More actions for Felix Omondi';
async function openMenu(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: MORE }));
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
}
async function pick(user: UserEvent, name: string) {
  await openMenu(user);
  await user.click(screen.getByRole('menuitem', { name }));
}

beforeEach(() => {
  vi.resetAllMocks();
  redirect.mockImplementation((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  });
});

describe('UserRecordLayout: the record', () => {
  it('shows the person, their onboarding state and membership status, with the tab body below', async () => {
    setup();

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Felix Omondi' })).toBeInTheDocument();
    expect(screen.getByText('felix.omondi · felix.omondi@greenfield.example')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to users' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    // The two hero chips, in words (their source and order are pinned by the next test).
    expect(screen.getByText('Active', { selector: '.MuiChip-label' })).toBeInTheDocument();
    expect(screen.getByText('Membership active')).toBeInTheDocument();
    expect(screen.getByText('Tab body')).toBeInTheDocument();
  });

  // Task 1's onboarding table, as literals. Every row's onboarding label differs from the account
  // status's own wording, so a hero that showed the account status (or swapped the two chips) fails.
  it.each([
    ['PENDING_APPROVAL', 'DRAFT', 'Awaiting approval', 'Membership pending approval'],
    ['ACTIVE', 'INVITED', 'Awaiting first sign-in', 'Membership active'],
    ['PENDING_APPROVAL', 'LOCKED', 'Account locked', 'Membership pending approval'],
    ['ACTIVE', 'DRAFT', 'Account not ready', 'Membership active'],
    ['REVOKED', 'ACTIVE', 'Revoked', 'Membership revoked'],
  ])(
    'heads a %s membership of a %s account with its onboarding state, then the membership status',
    async (membershipStatus, userStatus, onboarding, membership) => {
      setup({ membershipStatus, userStatus });

      await show();

      expect(
        screen.getAllByText(/./, { selector: '.MuiChip-label' }).map((chip) => chip.textContent),
      ).toEqual([onboarding, membership]);
    },
  );

  it('offers Roles & access at All branches to a view held only through a branch grant', async () => {
    setup({
      permissions: without('role_assignment.view'),
      elsewhere: ['role_assignment.view'],
    });

    await show();

    expect(tabNames()).toEqual(['Overview', 'Roles & access', 'Branch assignments', 'Audit']);
  });

  it('says so when the membership read that tells where provisioning stands fails', async () => {
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'PROVISIONING_IDP',
      invitation: new BackendApiError(500, {}),
    });

    await show();

    expect(screen.getByText(/couldn't be read, so Retry isn't offered/)).toBeInTheDocument();
  });

  it('names a user whose identity is still being provisioned in words, never "Provisioning idp"', async () => {
    // An invitation that couldn't be read: the account's own status is all that is known.
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'PROVISIONING_IDP',
      invitation: null,
    });

    await show();

    expect(screen.getByText('Provisioning identity')).toBeInTheDocument();
    expect(screen.getByText('Membership pending approval')).toBeInTheDocument();
    expect(screen.queryByText(/idp/i)).not.toBeInTheDocument();
  });

  // BG-11: the membership's invitation splits it, read only for a provisioning pending member.
  it.each([
    ['IN_PROGRESS', 'Identity in progress'],
    ['FAILED', 'Identity failed'],
    [null, 'Provisioning identity'],
    [new BackendApiError(500, {}), 'Provisioning identity'],
  ])('heads a provisioning member whose invitation is %s with "%s"', async (invitation, chip) => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'PROVISIONING_IDP', invitation });

    await show();

    expect(getMembership).toHaveBeenCalledWith(MEMBERSHIP);
    expect(
      screen.getAllByText(/./, { selector: '.MuiChip-label' }).map((label) => label.textContent),
    ).toEqual([chip, 'Membership pending approval']);
  });

  it('reads no membership for any other member, or without membership.view tenant-wide', async () => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'DRAFT' });
    await show();
    setup({ membershipStatus: 'ACTIVE', userStatus: 'INVITED' });
    await show();
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'PROVISIONING_IDP',
      permissions: without('membership.view'),
    });
    await show();
    // BG-33: the platform checks it tenant-wide, so a branch grant reads nothing.
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'PROVISIONING_IDP',
      permissions: without('membership.view'),
      elsewhere: ['membership.view'],
    });
    await show();

    expect(getMembership).not.toHaveBeenCalled();
  });

  it('answers a record the backend does not have with not-found', async () => {
    setup();
    getUser.mockRejectedValue(new BackendApiError(404, { code: 'resource_not_found' }));

    await expect(
      UserRecordLayout({ children: <p>Tab body</p>, params: Promise.resolve({ userId: FELIX }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the forbidden state, under the only h1, when the record cannot be read', async () => {
    setup();
    getUser.mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'User record' })).toBeInTheDocument();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    // Neither the hero, the tabs nor the tab body is shown over a record that did not load.
    expect(screen.queryByRole('navigation', { name: /sections$/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Tab body')).not.toBeInTheDocument();
  });

  it('shows the error state, with its reference, for any other failure', async () => {
    setup();
    getUser.mockRejectedValue(new BackendApiError(500, { requestId: 'req-1' }));

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'User record' })).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Reference: req-1')).toBeInTheDocument();
    expect(screen.queryByText("You don't have permission")).not.toBeInTheDocument();
    expect(screen.queryByText('Tab body')).not.toBeInTheDocument();
  });
});

describe('UserRecordLayout: the tabs', () => {
  it('lists every section the holder can read, linked by the lower-case id', async () => {
    setup();

    await show(FELIX.toUpperCase());

    expect(tabNames()).toEqual(['Overview', 'Roles & access', 'Branch assignments', 'Audit']);
    expect(
      within(sections())
        .getAllByRole('tab')
        .map((tab) => tab.getAttribute('href')),
    ).toEqual([
      `/admin/users/${FELIX}`,
      `/admin/users/${FELIX}/access`,
      `/admin/users/${FELIX}/branches`,
      `/admin/users/${FELIX}/audit`,
    ]);
  });

  it.each([
    ['role_assignment.view', 'Roles & access'],
    ['branch_assignment.view', 'Branch assignments'],
    ['audit.view', 'Audit'],
  ])('hides the %s section, and only it, without that code', async (code, tab) => {
    setup({ permissions: without(code) });

    await show();

    expect(tabNames()).not.toContain(tab);
    expect(tabNames()).toHaveLength(3);
    expect(tabNames()[0]).toBe('Overview');
  });

  // BG-03: the search by user answers with every branch a grant covers, at All branches too.
  it('offers Branch assignments at All branches to a view held only through a branch grant', async () => {
    setup({
      permissions: without('branch_assignment.view'),
      elsewhere: ['branch_assignment.view'],
    });

    await show();

    expect(tabNames()).toEqual(['Overview', 'Roles & access', 'Branch assignments', 'Audit']);
  });

  it('offers the Overview alone when the context did not resolve', async () => {
    setup();
    getCurrentContextProfile.mockResolvedValue(CONTEXT_NOT_SELECTED);

    await show();

    expect(tabNames()).toEqual(['Overview']);
  });
});

describe('UserRecordLayout: the membership actions', () => {
  // BG-09: the user read carries the membership's id, so nothing is looked up.
  it("offers the membership's actions by the id the user read carries", async () => {
    setup();

    await show();

    expect(getUser).toHaveBeenCalledTimes(1);
    expect(await openMenu(userEvent.setup())).toEqual(['Suspend', 'Revoke']);
  });

  it('carries the membership, the rendered organisation and a minted key into each dialog (rule 6)', async () => {
    const user = userEvent.setup();
    setup();
    await show();

    await pick(user, 'Suspend');

    const dialog = await screen.findByRole('dialog', { name: 'Suspend Felix Omondi?' });
    expect(hidden('membershipId', dialog)).toBe(MEMBERSHIP);
    expect(hidden('contextOrganisationId', dialog)).toBe(ORG);
    expect(hidden('idempotencyKey', dialog)).toMatch(UUID);
  });

  // Layer 12, P-3: a 202 approval keeps the membership pending and moves only the user, so Reject &
  // revoke carries the account status this layout rendered (including a provisioning record, which
  // 10 deliberately leaves revocable). A plain Revoke names none.
  it.each(['DRAFT', 'PROVISIONING_IDP'])(
    'names the rendered %s user status in Reject & revoke, with the expected membership status',
    async (userStatus) => {
      const user = userEvent.setup();
      setup({ membershipStatus: 'PENDING_APPROVAL', userStatus });
      await show();

      await user.click(screen.getByRole('button', { name: 'Reject & revoke' }));

      const dialog = await screen.findByRole('alertdialog', {
        name: 'Reject and revoke Felix Omondi?',
      });
      expect(hidden('expectedStatus', dialog)).toBe('PENDING_APPROVAL');
      expect(hidden('expectedUserStatus', dialog)).toBe(userStatus);
    },
  );

  // BG-11: Retry in Approve's place once provisioning failed, never both.
  it('offers Retry provisioning, not Approve, once creating the identity failed', async () => {
    const user = userEvent.setup();
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'PROVISIONING_IDP',
      invitation: 'FAILED',
      inviter: ME, // the inviter may retry: it is no approval
    });
    await show();

    expect(button('Approve')).toBeNull();
    expect(button('Retry provisioning')).toBeEnabled();
    expect(button('Reject & revoke')).toBeEnabled();
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Retry provisioning' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Retry identity provisioning for Felix Omondi?',
    });
    expect(hidden('membershipId', dialog)).toBe(MEMBERSHIP);
    expect(hidden('contextOrganisationId', dialog)).toBe(ORG);
    expect(hidden('idempotencyKey', dialog)).toMatch(UUID);
  });

  it.each([
    ['in progress', 'IN_PROGRESS'],
    ['unread', new BackendApiError(500, {})],
  ])('offers neither Approve nor Retry while provisioning is %s', async (_case, invitation) => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'PROVISIONING_IDP', invitation });
    await show();

    expect(button('Approve')).toBeNull();
    expect(button('Retry provisioning')).toBeNull();
    expect(button('Reject & revoke')).toBeEnabled();
  });

  it('offers Resend invitation to an invited account with user.invite and its views', async () => {
    const user = userEvent.setup();
    setup({
      membershipStatus: 'ACTIVE',
      userStatus: 'INVITED',
      permissions: [...ALL_CODES, 'user.invite', 'user.view'],
    });
    const { unmount } = await show();
    expect(await openMenu(user)).toEqual(['Resend invitation', 'Suspend', 'Revoke']);
    unmount();

    // Without user.view, which user.invite implies (ADR 0030), it isn't offered.
    setup({
      membershipStatus: 'ACTIVE',
      userStatus: 'INVITED',
      permissions: [...ALL_CODES, 'user.invite'],
    });
    await show();
    expect(await openMenu(user)).toEqual(['Suspend', 'Revoke']);
  });

  it('names no expected status of any kind in a plain Revoke', async () => {
    const user = userEvent.setup();
    setup();
    await show();

    await pick(user, 'Revoke');

    const dialog = await screen.findByRole('alertdialog', {
      name: "Revoke Felix Omondi's membership?",
    });
    expect(hidden('membershipId', dialog)).toBe(MEMBERSHIP);
    expect(hidden('expectedStatus', dialog)).toBeUndefined();
    expect(hidden('expectedUserStatus', dialog)).toBeUndefined();
  });

  it('leaves Suspend and Revoke out on your own record, with the reason', async () => {
    setup({ signedInAs: FELIX });

    await show();

    // Nothing else is open to them, so the header has no action at all.
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(OWN_MEMBERSHIP)).toBeInTheDocument();
  });

  it("offers them on someone else's record (the control for the case above)", async () => {
    setup({ signedInAs: ME });

    await show();

    expect(await openMenu(userEvent.setup())).toEqual(['Suspend', 'Revoke']);
    expect(screen.queryByText(OWN_MEMBERSHIP)).not.toBeInTheDocument();
  });

  // BG-08: the inviter is the record's `created_by`; the switch decides (decision Q4).
  it("leaves Approve out for the user's inviter while maker-checker is on, with the reason", async () => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'DRAFT', inviter: ME });

    await show();

    expect(readMakerCheckerSwitch).toHaveBeenCalledExactlyOnceWith(
      'user_invites',
      expect.objectContaining({ permissions: ALL_CODES }),
    );
    expect(button('Approve')).toBeNull();
    expect(screen.getByText(USER_MAKER_CHECKER_BLOCKED)).toBeInTheDocument();
    // Rejecting is not approving: it stays available.
    expect(button('Reject & revoke')).toBeEnabled();
  });

  it('lets the inviter approve while maker-checker is off, saying so', async () => {
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'DRAFT',
      inviter: ME,
      switchState: 'off',
    });

    await show();

    expect(button('Approve')).toBeEnabled();
    expect(screen.getByText(SELF_APPROVAL_NOTE_USERS)).toBeInTheDocument();
  });

  it('leaves Approve enabled for the inviter when the switch can’t be read, for the platform to decide', async () => {
    setup({
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'DRAFT',
      inviter: ME,
      switchState: 'unknown',
    });

    await show();

    expect(button('Approve')).toBeEnabled();
    expect(screen.queryByText(USER_MAKER_CHECKER_BLOCKED)).not.toBeInTheDocument();
    expect(screen.queryByText(SELF_APPROVAL_NOTE_USERS)).not.toBeInTheDocument();
  });

  it('leaves Approve enabled when someone else invited them, reading no switch', async () => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'DRAFT', inviter: VICTOR });

    await show();

    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
    expect(button('Approve')).toBeEnabled();
    expect(screen.queryByText(USER_MAKER_CHECKER_BLOCKED)).not.toBeInTheDocument();
  });

  it('knows its inviter from the record without audit.view', async () => {
    setup({
      permissions: without('audit.view'),
      membershipStatus: 'PENDING_APPROVAL',
      userStatus: 'DRAFT',
      inviter: ME,
    });

    await show();

    expect(button('Approve')).toBeNull();
    expect(screen.getByText(USER_MAKER_CHECKER_BLOCKED)).toBeInTheDocument();
  });

  it('reads no switch when Approve is not on offer', async () => {
    setup({ membershipStatus: 'ACTIVE', inviter: ME });

    await show();

    expect(button(MORE)).toBeInTheDocument(); // the hero did render its actions
    expect(button('Approve')).not.toBeInTheDocument();
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
  });

  it('withholds Approve for a user whose identity is being provisioned, and keeps Reject & revoke', async () => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'PROVISIONING_IDP' });

    await show();

    expect(button('Approve')).not.toBeInTheDocument();
    expect(button('Reject & revoke')).toBeEnabled();
  });

  it("leaves Approve out, with the reason, for a user whose account can't be approved", async () => {
    setup({ membershipStatus: 'PENDING_APPROVAL', userStatus: 'LOCKED' });

    await show();

    expect(button('Approve')).toBeNull();
    expect(screen.getByText(accountBlockedNote('LOCKED'))).toBeInTheDocument();
  });

  it('offers no action, and says nothing of it, without membership.view', async () => {
    setup({ permissions: without('membership.view') });

    await show();

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/ability to view memberships/)).toBeNull();
  });

  it('shows neither actions nor a note to a holder with no lifecycle code', async () => {
    setup({
      permissions: ['membership.view', 'role_assignment.view'],
      membershipStatus: 'ACTIVE',
    });

    await show();

    expect(screen.getByRole('heading', { level: 1, name: 'Felix Omondi' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('UserRecordLayout: Edit membership (BG-17)', () => {
  // No lifecycle code, so Edit membership is the only action the header can hold.
  const VIEWS = ['membership.view', 'role_assignment.view', 'branch_assignment.view'];
  const editButton = () => button('Edit membership');

  it('is offered in the header to a tenant-wide holder of membership.update and its view', async () => {
    setup({ permissions: [...VIEWS, 'membership.update', 'branch.view'] });

    await show();

    expect(editButton()).toBeInTheDocument();
    // One page of 100 ACTIVE branches by name, as the Assign-branch drawer reads them.
    expect(listBranches).toHaveBeenCalledWith({
      status: 'ACTIVE',
      sort: { by: 'branchName', dir: 'ASC' },
      page: 0,
      size: 100,
    });
  });

  // Review Focus 3: a mutation held without its view, or only at the selected branch.
  it.each([
    ['without membership.update', { permissions: VIEWS }],
    [
      'with membership.update but no membership.view',
      { permissions: ['membership.update', 'role_assignment.view'] },
    ],
    [
      'with membership.update held only at the selected branch',
      {
        permissions: [...VIEWS, 'membership.update'],
        branchOnly: ['membership.update'],
        selectedBranch: { id: WESTLANDS, name: 'Westlands Branch' },
      },
    ],
  ])('is not offered %s, and reads no branches', async (_case, overrides) => {
    setup({ ...overrides });

    await show();

    expect(editButton()).not.toBeInTheDocument();
    expect(listBranches).not.toHaveBeenCalled();
  });

  it.each([
    ['a revoked membership', { membershipStatus: 'REVOKED' }],
    ['a system membership', { membershipType: 'SYSTEM' }],
  ])('is not offered for %s (422)', async (_case, overrides) => {
    setup({ permissions: [...VIEWS, ...EDITOR, 'branch.view'], ...overrides });

    await show();

    expect(editButton()).not.toBeInTheDocument();
    expect(listBranches).not.toHaveBeenCalled();
  });

  it('is offered on your own membership: the platform has no self rule here', async () => {
    setup({ permissions: [...VIEWS, ...EDITOR], signedInAs: FELIX });

    await show();

    expect(editButton()).toBeInTheDocument();
  });

  it('opens on the membership as read, offering the ACTIVE branches and None', async () => {
    const user = userEvent.setup();
    setup({ permissions: [...VIEWS, ...EDITOR, 'branch.view'] });
    await show();

    await user.click(editButton() ?? document.body);
    const dialog = screen.getByRole('dialog', { name: "Edit Felix Omondi's membership" });
    expect(within(dialog).getByRole('combobox', { name: 'Membership type' })).toHaveTextContent(
      /^Staff$/,
    );
    const branch = within(dialog).getByRole('combobox', { name: 'Primary branch' });
    expect(branch).toHaveTextContent(/^Westlands Branch \(WESTLANDS\)$/);
    expect(branch).toHaveAccessibleDescription('Shown on their record as their main branch.');
    await user.click(branch);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'None',
      'Head Office (HEAD_OFFICE)',
      'Westlands Branch (WESTLANDS)',
    ]);
  });

  it('keeps the current branch on offer when it was not listed, and says how much was', async () => {
    const user = userEvent.setup();
    setup({
      permissions: [...VIEWS, ...EDITOR, 'branch.view'],
      activeBranches: [{ id: HEAD_OFFICE, branchName: 'Head Office', branchCode: 'HEAD_OFFICE' }],
      activeHasNext: true,
    });
    await show();

    await user.click(editButton() ?? document.body);
    const branch = screen.getByRole('combobox', { name: 'Primary branch' });
    expect(branch).toHaveTextContent(/^Westlands Branch \(WESTLANDS\)$/);
    expect(branch).toHaveAccessibleDescription(
      'Shown on their record as their main branch. Only the first 100 active branches are listed.',
    );
    await user.click(branch);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'None',
      'Head Office (HEAD_OFFICE)',
      'Westlands Branch (WESTLANDS)',
    ]);
  });

  it('says only the branches you can view are listed for a branch-scoped branch.view', async () => {
    const user = userEvent.setup();
    setup({
      permissions: [...VIEWS, ...EDITOR, 'branch.view'],
      branchOnly: ['branch.view'],
    });
    await show();

    await user.click(editButton() ?? document.body);
    expect(screen.getByRole('combobox', { name: 'Primary branch' })).toHaveAccessibleDescription(
      'Shown on their record as their main branch. Only branches you can view are shown.',
    );
  });

  // A failed read says so and to refresh, apart from a holder with no branch.view.
  it.each([
    [
      'without branch.view, reading none',
      [...VIEWS, ...EDITOR],
      undefined,
      "Branches can't be listed here, so you can keep the current primary branch or choose None.",
    ],
    [
      'when the branch read failed, saying so',
      [...VIEWS, ...EDITOR, 'branch.view'],
      new BackendApiError(500, { requestId: 'req-branches' }),
      "Branches couldn't be loaded. You can keep the current primary branch or choose None; refresh to try again.",
    ],
  ])('offers None and the current branch only %s', async (_case, permissions, failure, hint) => {
    const user = userEvent.setup();
    setup({ permissions, ...(failure && { activeBranches: failure }) });
    await show();

    await user.click(editButton() ?? document.body);
    const branch = screen.getByRole('combobox', { name: 'Primary branch' });
    expect(branch).toHaveAccessibleDescription(hint);
    await user.click(branch);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'None',
      'Westlands Branch (WESTLANDS)',
    ]);
    if (!failure) expect(listBranches).not.toHaveBeenCalled();
  });

  it('is not offered when the membership read failed', async () => {
    setup({
      permissions: [...VIEWS, ...EDITOR, 'branch.view'],
      invitation: new BackendApiError(500, { requestId: 'req-2' }),
    });

    await show();

    expect(editButton()).not.toBeInTheDocument();
  });
});
